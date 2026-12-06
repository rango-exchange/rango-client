import type { ConnectedWallet } from '../../store/slices/wallets';
import type {
  ExecutionEvents,
  HistoryItem,
  RouteEvent,
  StepEvent,
} from '@rango-dev/sdk';

import { act } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from '../../services/eventEmitter';
import { useNotificationStore } from '../../store/notification';
import { createHistoryItem, createTransaction } from '../../test-utils/fakeSdk';
import { BNB, ETH, swap, USDT } from '../../test-utils/quoteMessageGoldens';
import { renderWithStores } from '../../test-utils/renderWithStores';
import { WidgetEvents } from '../../types';

import { useSubscribeToWidgetEvents } from './useSubscribeToWidgetEvents';

const REQUEST_ID = 'request-1';
const CREATED_AT = 1700000000000;

function wallet(chain: string, walletType: string, address: string) {
  return {
    chain,
    walletType,
    address,
    selected: true,
  } as unknown as ConnectedWallet;
}

// The confirmed quote selects metamask 0xa on ETH and metamask 0xb on BSC.
const ETH_METAMASK = wallet('ETH', 'metamask', '0xA');
const BSC_METAMASK = wallet('BSC', 'metamask', '0xb');
const CONNECTED_WALLETS = [
  ETH_METAMASK,
  BSC_METAMASK,
  // Same address and chain, another wallet.
  wallet('ETH', 'okx', '0xa'),
  // Same wallet and chain, another address.
  wallet('ETH', 'metamask', '0xc'),
  // Same wallet and address, another chain.
  wallet('POLYGON', 'metamask', '0xa'),
];

const VIEW = createHistoryItem({
  requestId: REQUEST_ID,
  swaps: [swap({ from: ETH, to: BNB })],
  selectedWallets: {
    ETH: { address: '0xa', walletId: 'metamask' },
    BSC: { address: '0xb', walletId: 'metamask' },
  },
  transactions: {
    's1.p0': createTransaction({ step: 1, type: 'prerequisite' }),
    s1: createTransaction({ step: 1, type: 'tx', outputAmount: '0.5' }),
  },
  createdAt: CREATED_AT,
});

function Subscriber() {
  useSubscribeToWidgetEvents();
  return null;
}

function renderSubscriber() {
  const fetchBalances = vi.fn(async () => undefined);
  renderWithStores(<Subscriber />, {
    connectedWallets: CONNECTED_WALLETS,
    fetchBalances,
  });
  return fetchBalances;
}

function emitStepEvent(event: StepEvent, transactionId: string | null) {
  const payload: ExecutionEvents['stepEvent'] = {
    event,
    step: 1,
    transactionId,
    view: VIEW,
  };
  act(() => eventEmitter.emit(WidgetEvents.StepEvent, payload));
}

beforeEach(() => {
  useNotificationStore.setState({ isSynced: true, notifications: [] });
});

describe('balance refresh on step events', () => {
  test.each<[string, StepEvent, string | null]>([
    ['succeeded', { type: 'succeeded' }, 's1'],
    ['a main tx sent', { type: 'tx_execution', status: 'tx_sent' }, 's1'],
  ])('refreshes the matching wallets when %s', (_, event, transactionId) => {
    const fetchBalances = renderSubscriber();

    emitStepEvent(event, transactionId);

    expect(fetchBalances).toHaveBeenCalledTimes(1);
    expect(fetchBalances.mock.calls[0]).toEqual([
      [ETH_METAMASK, BSC_METAMASK],
      { selectedCustomTokens: [], shouldFetchCustomTokens: false },
    ]);
  });

  test.each<[string, StepEvent, string | null]>([
    [
      'a prerequisite tx sent',
      { type: 'tx_execution', status: 'tx_sent' },
      's1.p0',
    ],
    [
      'a main tx still being created',
      { type: 'tx_execution', status: 'create_tx' },
      's1',
    ],
    ['the step starting', { type: 'started' }, null],
    ['an approval succeeding', { type: 'approval_tx_succeeded' }, 's1.p0'],
  ])('does not refresh on %s', (_, event, transactionId) => {
    const fetchBalances = renderSubscriber();

    emitStepEvent(event, transactionId);

    expect(fetchBalances).not.toHaveBeenCalled();
  });
});

describe('notifications from step events', () => {
  test('stores the message and severity under the confirmed quote request id', () => {
    renderSubscriber();

    emitStepEvent({ type: 'succeeded' }, 's1');

    const { notifications } = useNotificationStore.getState();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      requestId: REQUEST_ID,
      event: {
        type: 'succeeded',
        message: 'You received 0.5 BSC.BNB, hooray!',
        messageSeverity: 'success',
      },
      route: {
        creationTime: CREATED_AT,
        from: { blockchain: 'ETH', symbol: 'ETH', address: null },
        to: { blockchain: 'BSC', symbol: 'BNB', address: null },
      },
    });
  });

  test('replaces the swap entry with its latest event', () => {
    renderSubscriber();

    emitStepEvent({ type: 'tx_execution', status: 'send_tx' }, 's1.p0');
    expect(useNotificationStore.getState().notifications).toMatchObject([
      {
        requestId: REQUEST_ID,
        event: {
          message: "Please confirm 'swapper' smart contract access to ETH.ETH",
          messageSeverity: 'warning',
        },
      },
    ]);

    emitStepEvent({ type: 'tx_execution', status: 'send_tx' }, 's1');
    expect(useNotificationStore.getState().notifications).toMatchObject([
      {
        requestId: REQUEST_ID,
        event: {
          message: 'Please confirm transaction request in your wallet',
          messageSeverity: 'warning',
        },
      },
    ]);
  });
});

describe('notifications from route events', () => {
  // A two-step swap: ETH to BNB, then BNB to USDT.
  const TWO_STEP_VIEW = createHistoryItem({
    requestId: REQUEST_ID,
    swaps: [swap({ from: ETH, to: BNB }), swap({ from: BNB, to: USDT })],
    transactions: {
      s1: createTransaction({ step: 1, type: 'tx', outputAmount: '0.5' }),
      s2: createTransaction({ step: 2, type: 'tx', outputAmount: '42' }),
    },
    createdAt: CREATED_AT,
  });

  function emitRouteEvent(event: RouteEvent, view: HistoryItem) {
    const payload: ExecutionEvents['routeEvent'] = { event, view };
    act(() => eventEmitter.emit(WidgetEvents.RouteEvent, payload));
  }

  function emitTwoStepStepEvent(event: StepEvent, step: number) {
    const payload: ExecutionEvents['stepEvent'] = {
      event,
      step,
      transactionId: `s${step}`,
      view: TWO_STEP_VIEW,
    };
    act(() => eventEmitter.emit(WidgetEvents.StepEvent, payload));
  }

  test('stores the last step output when the swap succeeds', () => {
    renderSubscriber();

    emitRouteEvent({ type: 'succeeded' }, TWO_STEP_VIEW);

    const { notifications } = useNotificationStore.getState();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      requestId: REQUEST_ID,
      event: {
        type: 'succeeded',
        message: 'You received 42 ETH.USDT, hooray!',
        messageSeverity: 'success',
      },
      route: {
        creationTime: CREATED_AT,
        from: { blockchain: 'ETH', symbol: 'ETH' },
        to: { blockchain: 'ETH', symbol: 'USDT' },
      },
    });
  });

  test('the swap success replaces the step successes', () => {
    renderSubscriber();

    emitTwoStepStepEvent({ type: 'succeeded' }, 1);
    emitTwoStepStepEvent({ type: 'succeeded' }, 2);
    emitRouteEvent({ type: 'succeeded' }, TWO_STEP_VIEW);

    expect(useNotificationStore.getState().notifications).toMatchObject([
      {
        requestId: REQUEST_ID,
        event: {
          type: 'succeeded',
          message: 'You received 42 ETH.USDT, hooray!',
          messageSeverity: 'success',
        },
      },
    ]);
  });

  test('stores the failure reason when the swap fails', () => {
    renderSubscriber();

    const failedView = createHistoryItem({
      requestId: REQUEST_ID,
      swaps: [swap({ from: ETH, to: BNB }), swap({ from: BNB, to: USDT })],
      failure: {
        reasonCode: 'TX_FAIL',
        message: 'Transaction failed in blockchain',
        detail: 'Bridge refunded the funds',
      },
      createdAt: CREATED_AT,
    });
    emitRouteEvent({ type: 'failed' }, failedView);

    expect(useNotificationStore.getState().notifications).toMatchObject([
      {
        requestId: REQUEST_ID,
        event: {
          type: 'failed',
          message: 'Swap failed: Bridge refunded the funds',
          messageSeverity: 'error',
        },
      },
    ]);
  });

  test('stores nothing when the swap starts', () => {
    renderSubscriber();

    emitRouteEvent({ type: 'started' }, TWO_STEP_VIEW);

    expect(useNotificationStore.getState().notifications).toEqual([]);
  });
});
