import type { HistoryItem } from '@rango-dev/sdk';

import { act, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from '../../services/eventEmitter';
import { createFakeSdk, createHistoryItem } from '../../test-utils/fakeSdk';
import { renderWithStores } from '../../test-utils/renderWithStores';

import InProgressTransactionBadge from './InProgressTransactionBadge';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/wallets-react', () => ({
  useWallets: () => ({ hubProvider: vi.fn() }),
}));

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../../test-utils/uiStubs')),
}));

const BADGE_ID = 'widget-header-history-badge-container';

let sdk: ReturnType<typeof createFakeSdk>;

beforeEach(() => {
  sdk = createFakeSdk();
  fake.sdk = sdk;
});

function renderBadge() {
  const { container } = renderWithStores(<InProgressTransactionBadge />);
  return () => container.querySelector(`#${BADGE_ID}`);
}

const swapWith = (status: HistoryItem['_queue']['status']) =>
  createHistoryItem({ requestId: status, status });

describe('InProgressTransactionBadge', () => {
  test('shows when a swap is running', async () => {
    sdk.addHistoryItems(swapWith('SUCCESS'), swapWith('RUNNING'));
    const badge = renderBadge();

    await waitFor(() => expect(badge()).not.toBeNull());
  });

  test.each(['PENDING', 'BLOCKED', 'SUCCESS', 'FAILED', 'CANCELED'] as const)(
    'hides when the only swap is %s',
    async (status) => {
      sdk.addHistoryItems(swapWith(status));
      const badge = renderBadge();

      await waitFor(() => expect(sdk.history.getAll).toHaveBeenCalled());
      await act(async () => undefined);
      expect(badge()).toBeNull();
    }
  );

  test('shows once a swap starts running, and hides once it ends', async () => {
    const badge = renderBadge();
    await waitFor(() => expect(sdk.history.getAll).toHaveBeenCalled());
    expect(badge()).toBeNull();

    const running = swapWith('RUNNING');
    sdk.addHistoryItems(running);
    act(() => eventEmitter.emit('changed', running));
    await waitFor(() => expect(badge()).not.toBeNull());

    await sdk.cancel('RUNNING');
    act(() => eventEmitter.emit('changed', running));
    await waitFor(() => expect(badge()).toBeNull());
  });
});
