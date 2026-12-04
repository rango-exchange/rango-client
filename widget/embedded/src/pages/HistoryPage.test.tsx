import type { HistoryItem } from '@rango-dev/sdk';
import type { PropsWithChildren, ReactNode } from 'react';

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { createFakeSdk, createHistoryItem } from '../test-utils/fakeSdk';
import { BNB, ETH, swap, USDT } from '../test-utils/quoteMessageGoldens';
import { renderWithStores } from '../test-utils/renderWithStores';

import { HistoryPage } from './HistoryPage';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/wallets-react', () => ({
  useWallets: () => ({ hubProvider: vi.fn() }),
}));

type GroupedListProps = {
  groupCounts: number[];
  groupContent: (index: number) => ReactNode;
  itemContent: (index: number, groupIndex: number) => ReactNode;
};

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../test-utils/uiStubs')),
  Skeleton: () => <span role="progressbar" />,
  // The virtualized list renders nothing without a measured viewport: list every group and item instead.
  GroupedVirtualizedList: ({
    groupCounts,
    groupContent,
    itemContent,
  }: GroupedListProps) => {
    let index = 0;
    return (
      <>
        {groupCounts.map((count, groupIndex) => (
          // eslint-disable-next-line react/no-array-index-key -- a group is only its position
          <section key={groupIndex} aria-label={`group ${groupIndex}`}>
            {groupContent(groupIndex)}
            {Array.from({ length: count }, () => {
              const itemIndex = index++;
              return (
                <article key={itemIndex}>
                  {itemContent(itemIndex, groupIndex)}
                </article>
              );
            })}
          </section>
        ))}
      </>
    );
  },
}));

// The rest of the layout has no part in the list: keep only the header's suffix, which holds the Clear button.
vi.mock('../components/Layout', () => ({
  Layout: (props: PropsWithChildren<{ header: { suffix?: ReactNode } }>) => (
    <>
      {props.header.suffix}
      {props.children}
    </>
  ),
  PageContainer: (props: PropsWithChildren) => <>{props.children}</>,
}));

const TODAY = Date.now();
const EARLIER_TODAY = TODAY - 1;
const IN_2020 = Date.parse('2020-06-01T12:00:00');

let sdk: ReturnType<typeof createFakeSdk>;

beforeEach(() => {
  sdk = createFakeSdk();
  fake.sdk = sdk;
});

function seed(...items: HistoryItem[]) {
  sdk.addHistoryItems(...items);
}

const groups = async () => {
  const found = await screen.findAllByRole('region');
  return found as [HTMLElement, ...HTMLElement[]];
};
const rows = (group: HTMLElement) =>
  within(group)
    .getAllByRole('article')
    .map((row) => row.textContent);

describe('HistoryPage', () => {
  test('lists the swaps newest first, grouped by date, with their status and current step', async () => {
    seed(
      createHistoryItem({
        requestId: 'old-failed',
        createdAt: IN_2020,
        status: 'FAILED',
        swaps: [swap({ from: ETH, to: USDT })],
      }),
      createHistoryItem({
        requestId: 'running-bridge',
        createdAt: EARLIER_TODAY,
        status: 'RUNNING',
        // On its second step, which bridges.
        finishedSwapSteps: 1,
        swaps: [swap({ from: ETH, to: USDT }), swap({ from: USDT, to: BNB })],
      }),
      createHistoryItem({
        requestId: 'running-swap',
        createdAt: TODAY,
        status: 'RUNNING',
        swaps: [swap({ from: ETH, to: USDT }), swap({ from: USDT, to: BNB })],
      })
    );

    renderWithStores(<HistoryPage />);

    const [today, year2020] = (await groups()) as [HTMLElement, HTMLElement];
    expect(within(today).getByText('Today')).toBeTruthy();
    expect(rows(today)).toEqual([
      expect.stringMatching(
        /In progress.*ETH.*BNB.*Waiting for the swap transaction/
      ),
      expect.stringMatching(
        /In progress.*ETH.*BNB.*Waiting for the bridge transaction/
      ),
    ]);
    expect(within(year2020).getByText('2020')).toBeTruthy();
    expect(rows(year2020)).toEqual([
      expect.stringMatching(/Failed.*ETH.*USDT/),
    ]);
  });

  test('shows its loading state until the first read, then lists the swaps', async () => {
    seed(
      createHistoryItem({
        requestId: 'request-1',
        createdAt: TODAY,
        status: 'SUCCESS',
      })
    );
    let read = () => {};
    const firstRead = sdk.history.getAll.getMockImplementation();
    sdk.history.getAll.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (read = resolve));
      return firstRead!();
    });

    renderWithStores(<HistoryPage />);

    await waitFor(() => expect(sdk.history.getAll).toHaveBeenCalled());
    expect(screen.getAllByRole('progressbar')).not.toHaveLength(0);
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.queryByText('No transactions')).toBeNull();

    read();

    const [today] = await groups();
    expect(rows(today)).toEqual([expect.stringMatching(/Completed/)]);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  test('clear history deletes every swap, then reads again so the list updates', async () => {
    seed(
      createHistoryItem({
        requestId: 'done',
        createdAt: TODAY,
        status: 'SUCCESS',
      }),
      createHistoryItem({
        requestId: 'failed',
        createdAt: TODAY,
        status: 'FAILED',
      }),
      createHistoryItem({
        requestId: 'running',
        createdAt: TODAY,
        status: 'RUNNING',
      })
    );
    renderWithStores(<HistoryPage />);
    const [today] = await groups();
    expect(rows(today)).toEqual([
      expect.stringMatching(/Completed/),
      expect.stringMatching(/Failed/),
      expect.stringMatching(/In progress/),
    ]);

    fireEvent.click(screen.getByText('Clear'));
    fireEvent.click(screen.getByText('Yes, Clear the history'));

    // The SDK leaves the running swap, which hasn't ended.
    await waitFor(() =>
      expect(rows(screen.getByRole('region'))).toEqual([
        expect.stringMatching(/In progress/),
      ])
    );
    expect(sdk.delete.mock.calls.map(([id]) => id).sort()).toEqual([
      'done',
      'failed',
      'running',
    ]);
  });
});
