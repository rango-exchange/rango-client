import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from './services/eventEmitter';
import { useUiStore } from './store/ui';
import { SwapRunner } from './SwapRunner';
import { createFakeSdk, createHistoryItem } from './test-utils/fakeSdk';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('./services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/wallets-react', () => ({
  useWallets: () => ({ hubProvider: vi.fn() }),
}));

describe('SwapRunner', () => {
  let sdk: ReturnType<typeof createFakeSdk>;

  beforeEach(() => {
    sdk = createFakeSdk();
    fake.sdk = sdk;
    useUiStore.setState({ isActiveTab: false });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ isActiveTab: false });
  });

  test('pauses in an inactive tab, then resumes when the tab becomes active', () => {
    render(<SwapRunner />);
    expect(sdk.pause).toHaveBeenCalledTimes(1);
    expect(sdk.resume).not.toHaveBeenCalled();

    act(() => useUiStore.setState({ isActiveTab: true }));
    expect(sdk.resume).toHaveBeenCalledTimes(1);
    expect(sdk.pause).toHaveBeenCalledTimes(1);

    act(() => useUiStore.setState({ isActiveTab: false }));
    expect(sdk.pause).toHaveBeenCalledTimes(2);
  });

  test('executes the blocked swaps again on every loaded event, until unmount', async () => {
    sdk.addHistoryItems(
      createHistoryItem({ requestId: 'running', status: 'RUNNING' }),
      createHistoryItem({
        requestId: 'blocked',
        status: 'BLOCKED',
        blocked: {
          reason: 'NETWORK_MISMATCH',
          metadata: { blockchain: 'ETH', address: '0xa', requiredChainId: '1' },
        },
      })
    );
    const { unmount } = render(<SwapRunner />);
    expect(sdk.execute).not.toHaveBeenCalled();

    act(() => eventEmitter.emit('loaded', undefined));
    await waitFor(() => expect(sdk.execute).toHaveBeenCalledWith('blocked'));
    expect(sdk.execute).toHaveBeenCalledTimes(1);

    unmount();
    act(() => eventEmitter.emit('loaded', undefined));
    await Promise.resolve();
    expect(sdk.history.getAll).toHaveBeenCalledTimes(1);
  });
});
