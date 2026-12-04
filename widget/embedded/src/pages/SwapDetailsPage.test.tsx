import type { HistoryItem } from '@rango-dev/sdk';
import type { PropsWithChildren, ReactNode } from 'react';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import React, { useEffect, useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from '../services/eventEmitter';
import {
  createFakeSdk,
  createHistoryItem,
  createTransaction,
} from '../test-utils/fakeSdk';
import { BNB, swap } from '../test-utils/quoteMessageGoldens';
import { renderWithStores } from '../test-utils/renderWithStores';

import { SwapDetailsPage } from './SwapDetailsPage';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

// What the stubbed `useWallets` reports about the step wallet; reset before each test.
const wallets = vi.hoisted(() => ({
  mobileWallet: false,
  canSwitchNetwork: false,
}));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../test-utils/uiStubs')),
}));

vi.mock('@rango-dev/wallets-react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWallets: () => ({
    getWalletInfo: (type: string) =>
      type === 'metamask'
        ? {
            name: 'MetaMask',
            img: '',
            installLink: '',
            mobileWallet: wallets.mobileWallet,
          }
        : undefined,
    state: () => ({
      connected: false,
      connecting: false,
      installed: false,
      namespaces: null,
    }),
    canSwitchNetworkTo: () => wallets.canSwitchNetwork,
  }),
}));

// The header buttons are what the page hands the layout.
vi.mock('../components/Layout', () => ({
  Layout: (
    props: PropsWithChildren<{
      header: { onCancel?: () => void; suffix?: ReactNode };
      footer: ReactNode;
    }>
  ) => (
    <>
      {props.header.onCancel && (
        <button id="test-header-cancel" onClick={props.header.onCancel}>
          Cancel
        </button>
      )}
      {props.header.suffix}
      {props.children}
      {props.footer}
    </>
  ),
  PageContainer: (props: PropsWithChildren) => <>{props.children}</>,
}));

const REQUEST_ID = 'request-1';
const CREATED_AT = new Date('2023-06-01T10:00:00').getTime();
const FINISHED_AT = new Date('2024-06-01T10:00:00').getTime();
const CANCEL_WARNING =
  "Warning: If you've already signed and sent a transaction, it won't be affected, but next swap steps will not be executed.";

let sdk: ReturnType<typeof createFakeSdk>;

beforeEach(() => {
  sdk = createFakeSdk();
  fake.sdk = sdk;
  wallets.mobileWallet = false;
  wallets.canSwitchNetwork = false;
});

// Opens the page at its route on top of `/`, so a navigation back lands on `/`.
function At(props: PropsWithChildren<{ path: string }>) {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    navigate(props.path);
    setReady(true);
  }, []);
  return ready ? <>{props.children}</> : null;
}

async function renderDetails(item: HistoryItem) {
  sdk.addHistoryItems(item);
  const result = renderWithStores(
    <At path={`/swaps/${REQUEST_ID}`}>
      <Routes>
        <Route path="/swaps/:requestId" element={<SwapDetailsPage />} />
        <Route path="/" element={null} />
      </Routes>
    </At>
  );
  await screen.findByText('Swaps steps');
  return result;
}

const byId = (id: string) => document.getElementById(id);
const stepStates = () =>
  Array.from(
    document.querySelectorAll('.widget-swap-details-step-item-container')
  ).map((step) => step.getAttribute('data-state'));
const loadingAlert = () => byId('widget-swap-details-loading-alert');

const TWO_STEPS = [swap(), swap({ from: { ...BNB }, to: { ...BNB } })];

describe('the swap details of a failed swap', () => {
  const failed = () =>
    createHistoryItem({
      requestId: REQUEST_ID,
      swaps: TWO_STEPS,
      status: 'FAILED',
      createdAt: CREATED_AT,
      finishedAt: FINISHED_AT,
      finishedSwapSteps: 1,
      failure: {
        reasonCode: 'TX_FAIL',
        message: 'Transaction failed in blockchain',
        detail: 'Bridge refunded the funds',
      },
      transactions: {
        s1: createTransaction({
          step: 1,
          type: 'tx',
          status: 'completed',
          outputAmount: '0.5',
          explorerUrl: [{ url: 'https://scan/approve', description: 'Swap' }],
        }),
        s2: createTransaction({
          step: 2,
          type: 'tx',
          status: 'completed',
          explorerUrl: [{ url: 'https://scan/bridge', description: null }],
        }),
      },
    });

  test('shows the steps, the failure, the finish time and the explorer links', async () => {
    await renderDetails(failed());

    expect(stepStates()).toEqual(['completed', 'error']);

    const failure = byId('widget-failed-swap-details-alert');
    expect(failure?.textContent).toContain('Transaction failed in blockchain');
    expect(failure?.textContent).toContain('Bridge refunded the funds');

    expect(screen.getByText('Finished at')).toBeTruthy();
    expect(document.body.textContent).toContain('2024');
    expect(document.body.textContent).not.toContain('2023');

    expect(screen.getByText('Swap Tx')).toBeTruthy();
    expect(screen.getByText('View transaction')).toBeTruthy();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const links = document.querySelectorAll<HTMLElement>(
      '#widget-swap-details-tx-link-icon-btn'
    );
    links.forEach((link) => fireEvent.click(link));
    expect(open.mock.calls.map(([url]) => url)).toEqual([
      'https://scan/approve',
      'https://scan/bridge',
    ]);
    open.mockRestore();
  });

  test('can be retried and deleted but not canceled', async () => {
    await renderDetails(failed());

    expect(byId('widget-swap-details-try-again-btn')).toBeTruthy();
    expect(byId('test-header-cancel')).toBeNull();

    fireEvent.click(byId('widget-swap-details-delete-btn') as HTMLElement);
    fireEvent.click(
      byId('widget-swap-details-modal-delete-swap-yes-btn') as HTMLElement
    );

    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/')
    );
    expect(sdk.delete).toHaveBeenCalledWith(REQUEST_ID);
    expect(await sdk.history.getAll()).toEqual([]);
  });
});

describe('the swap messages', () => {
  test('a user cancel failure shows the cancel warning as its detail', async () => {
    await renderDetails(
      createHistoryItem({
        requestId: REQUEST_ID,
        swaps: [swap()],
        status: 'CANCELED',
        finishedAt: FINISHED_AT,
        failure: {
          reasonCode: 'USER_CANCEL',
          message: 'Swap canceled by user.',
          detail: null,
        },
      })
    );

    const failure = byId('widget-failed-swap-details-alert');
    expect(failure?.textContent).toContain('Swap canceled by user.');
    expect(failure?.textContent).toContain(CANCEL_WARNING);
  });

  test('a tx fail failure shows its own detail', async () => {
    await renderDetails(
      createHistoryItem({
        requestId: REQUEST_ID,
        swaps: [swap()],
        status: 'FAILED',
        finishedAt: FINISHED_AT,
        failure: {
          reasonCode: 'TX_FAIL',
          message: 'Transaction failed',
          detail: 'Slippage exceeded',
        },
      })
    );

    const failure = byId('widget-failed-swap-details-alert');
    expect(failure?.textContent).toContain('Slippage exceeded');
    expect(failure?.textContent).not.toContain(CANCEL_WARNING);
  });

  test('a failure shows its message and detail as stored, without refining them', async () => {
    await renderDetails(
      createHistoryItem({
        requestId: REQUEST_ID,
        swaps: [swap()],
        status: 'FAILED',
        finishedAt: FINISHED_AT,
        failure: {
          reasonCode: 'CALL_WALLET_FAILED',
          message: 'Failed to fetch dynamically imported module',
          detail: 'chunk-wallet.js',
        },
      })
    );

    const failure = byId('widget-failed-swap-details-alert');
    expect(failure?.textContent).toContain(
      'Failed to fetch dynamically imported module'
    );
    expect(failure?.textContent).toContain('chunk-wallet.js');
    expect(failure?.textContent).not.toContain(
      'A network error occurred while processing your request.'
    );
  });
});

describe('a running swap', () => {
  const running = (
    status: HistoryItem['_storage']['transactions'][string]['execution']['status']
  ) =>
    createHistoryItem({
      requestId: REQUEST_ID,
      swaps: [swap()],
      status: 'RUNNING',
      createdAt: CREATED_AT,
      transactions: {
        s1: createTransaction({ step: 1, type: 'tx', status }),
      },
    });

  test('shows the creation time and the current step in progress', async () => {
    await renderDetails(running('not_started'));

    expect(stepStates()).toEqual(['in-progress']);
    expect(screen.getByText('Created at')).toBeTruthy();
    expect(document.body.textContent).toContain('2023');
    expect(byId('widget-swap-details-delete-btn')).toBeNull();
    expect(byId('widget-swap-details-try-again-btn')).toBeNull();
  });

  test('hides the loading alert once the wallet is asked to sign', async () => {
    await renderDetails(running('sign_requested'));

    expect(loadingAlert()).toBeNull();
  });

  test('shows "checking transaction status…" while the step is polled', async () => {
    await renderDetails(running('signed'));

    expect(loadingAlert()?.textContent).toContain(
      'Checking transaction status…'
    );
  });

  test('cancel calls the sdk cancel with the request id', async () => {
    await renderDetails(running('sign_requested'));

    fireEvent.click(byId('test-header-cancel') as HTMLElement);
    fireEvent.click(
      byId('widget-swap-details-modal-cancel-swap-yes-btn') as HTMLElement
    );
    expect(sdk.cancel).toHaveBeenCalledWith(REQUEST_ID);

    // The SDK emits `changed` after a cancel; the page reads the swap again.
    const canceled = (await sdk.history.get(REQUEST_ID)) as HistoryItem;
    act(() => eventEmitter.emit('changed', canceled));
    await waitFor(() =>
      expect(byId('widget-failed-swap-details-alert')?.textContent).toContain(
        CANCEL_WARNING
      )
    );
    expect(byId('widget-swap-details-delete-btn')).toBeTruthy();
  });
});

describe('a blocked swap', () => {
  const NETWORK_SWITCH_FAILED_TEXT =
    'The network switch could not be completed. Please try again, or switch the network manually in your wallet.';
  const metadata = { blockchain: 'ETH', address: '0x1' };
  const blocked = (
    blockedReason: NonNullable<HistoryItem['_queue']['blocked']>
  ) =>
    createHistoryItem({
      requestId: REQUEST_ID,
      swaps: [swap()],
      status: 'BLOCKED',
      blocked: blockedReason,
      selectedWallets: { ETH: { address: '0x1', walletId: 'metamask' } },
    });
  const networkMismatch = () =>
    blocked({
      reason: 'NETWORK_MISMATCH',
      metadata: { ...metadata, requiredChainId: '0x1' },
    });
  const dialog = () => document.querySelector('[role="dialog"]');

  test('network mismatch on a wallet that can switch opens "network switch failed", whose retry executes the swap again', async () => {
    wallets.canSwitchNetwork = true;
    await renderDetails(networkMismatch());

    expect(stepStates()).toEqual(['warning']);
    await waitFor(() =>
      expect(dialog()?.textContent).toContain('Network Switch Failed')
    );

    fireEvent.click(byId('widget-switch-network-try-again') as HTMLElement);
    expect(sdk.execute).toHaveBeenCalledWith(REQUEST_ID);
  });

  test('network mismatch on a mobile wallet opens "network switch failed"', async () => {
    wallets.mobileWallet = true;
    await renderDetails(networkMismatch());

    await waitFor(() =>
      expect(dialog()?.textContent).toContain('Network Switch Failed')
    );
  });

  test("network mismatch on a desktop wallet that can't switch opens no modal and shows the network switch text", async () => {
    await renderDetails(networkMismatch());
    // Let the page's effects run, so a modal they open would be there.
    await act(async () => undefined);

    expect(dialog()).toBeNull();
    expect(byId('widget-swap-details-short-alert')?.textContent).toContain(
      NETWORK_SWITCH_FAILED_TEXT
    );
    expect(document.body.textContent).not.toContain(
      'Waiting for changing wallet network'
    );
  });

  test.each(['NOT_CONNECTED', 'ACCOUNT_MISMATCH'] as const)(
    '%s opens the connect modal for the step wallet and shows "connect {wallet}"',
    async (reason) => {
      await renderDetails(blocked({ reason, metadata }));

      expect(
        byId('widget-swap-details-warning-alert-connect-wallet-alert')
          ?.textContent
      ).toContain('Connect MetaMask');
      // The step wallet isn't installed in this stub, so the wallet modal asks to install it.
      await waitFor(() =>
        expect(dialog()?.textContent).toContain('Install MetaMask')
      );
      expect(dialog()?.textContent).not.toContain('Network Switch Failed');
    }
  );
});
