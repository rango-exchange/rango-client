import type {
  OnWalletConnectHandler,
  OnWalletDisconnectHandler,
  WidgetContextInterface,
} from '../../containers/Wallets/Wallets.types';
import type { PropsWithChildren } from 'react';

import { cleanup, renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { WidgetContext } from '../../containers/Wallets';
import { createFakeSdk, createHistoryItem } from '../../test-utils/fakeSdk';

import { useBootstrap } from './useBootstrap';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

// The bootstrap hook's other jobs are out of this test's scope.
vi.mock('../useForceAutoConnect', () => ({ useForceAutoConnect: vi.fn() }));
vi.mock('../useSubscribeToWidgetEvents', () => ({
  useSubscribeToWidgetEvents: vi.fn(),
}));
vi.mock('../useSyncNotifications', () => ({ useSyncNotifications: vi.fn() }));
vi.mock('../../globalStyles', () => ({ globalFont: vi.fn() }));

const NOT_CONNECTED = {
  reason: 'NOT_CONNECTED',
  metadata: { blockchain: 'ETH', address: '0xa' },
} as const;

function mountUnderStubContext() {
  const handlers: {
    connect?: OnWalletConnectHandler;
    disconnect?: OnWalletDisconnectHandler;
  } = {};
  const context: WidgetContextInterface = {
    onConnectWallet: (handler) => {
      handlers.connect = handler;
    },
    onDisconnectWallet: (handler) => {
      handlers.disconnect = handler;
    },
  };
  const wrapper = ({ children }: PropsWithChildren) => (
    <WidgetContext.Provider value={context}>{children}</WidgetContext.Provider>
  );
  renderHook(() => useBootstrap(), { wrapper });
  return handlers;
}

describe('useBootstrap', () => {
  let sdk: ReturnType<typeof createFakeSdk>;

  beforeEach(() => {
    sdk = createFakeSdk();
    fake.sdk = sdk;
    sdk.addHistoryItems(
      createHistoryItem({ requestId: 'running', status: 'RUNNING' }),
      createHistoryItem({
        requestId: 'blocked',
        status: 'BLOCKED',
        blocked: NOT_CONNECTED,
      })
    );
  });

  afterEach(cleanup);

  test('a wallet connecting executes the blocked swaps again', async () => {
    const handlers = mountUnderStubContext();
    expect(handlers.connect).toBeDefined();
    expect(sdk.execute).not.toHaveBeenCalled();

    handlers.connect?.({ walletType: 'metamask', network: 'ETH' });

    await waitFor(() => expect(sdk.execute).toHaveBeenCalledWith('blocked'));
    expect(sdk.execute).toHaveBeenCalledTimes(1);
  });

  test('a wallet disconnecting executes the blocked swaps again', async () => {
    const handlers = mountUnderStubContext();
    expect(handlers.disconnect).toBeDefined();

    handlers.disconnect?.('metamask');

    await waitFor(() => expect(sdk.execute).toHaveBeenCalledWith('blocked'));
    expect(sdk.execute).toHaveBeenCalledTimes(1);
  });
});
