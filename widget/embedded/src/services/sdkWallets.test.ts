import { beforeEach, describe, expect, test, vi } from 'vitest';

import { createFakeSdk, createHistoryItem } from '../test-utils/fakeSdk';

import { unblockSwaps } from './sdkWallets';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('./httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

const BLOCKED_REASON = {
  reason: 'NOT_CONNECTED',
  metadata: { blockchain: 'ETH', address: '0xa' },
} as const;

describe('unblockSwaps', () => {
  let sdk: ReturnType<typeof createFakeSdk>;

  beforeEach(() => {
    sdk = createFakeSdk();
    fake.sdk = sdk;
  });

  test('executes again only the blocked swaps', async () => {
    sdk.addHistoryItems(
      createHistoryItem({ requestId: 'running', status: 'RUNNING' }),
      createHistoryItem({
        requestId: 'blocked-1',
        status: 'BLOCKED',
        blocked: BLOCKED_REASON,
      }),
      createHistoryItem({ requestId: 'succeeded', status: 'SUCCESS' }),
      createHistoryItem({
        requestId: 'blocked-2',
        status: 'BLOCKED',
        blocked: BLOCKED_REASON,
      }),
      createHistoryItem({ requestId: 'pending', status: 'PENDING' })
    );

    await unblockSwaps();

    expect(sdk.execute).toHaveBeenCalledTimes(2);
    expect(sdk.execute).toHaveBeenCalledWith('blocked-1');
    expect(sdk.execute).toHaveBeenCalledWith('blocked-2');
  });

  test('executes nothing when no swap is blocked', async () => {
    sdk.addHistoryItems(
      createHistoryItem({ requestId: 'running', status: 'RUNNING' })
    );

    await unblockSwaps();

    expect(sdk.execute).not.toHaveBeenCalled();
  });
});
