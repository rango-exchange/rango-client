import { beforeEach, describe, expect, test } from 'vitest';

import { createHistoryItem } from '../test-utils/fakeSdk';

import { useNotificationStore } from './notification';

const OLD_NOTIFICATION = {
  requestId: 'request-1',
  creationTime: 1,
  event: {
    type: 'succeeded',
    message: 'You received 1 ETH.USDT, hooray!',
    messageSeverity: 'success',
  },
  route: {
    creationTime: 1,
    from: { blockchain: 'ETH', symbol: 'ETH', address: null },
    to: { blockchain: 'ETH', symbol: 'USDT', address: '0x1' },
  },
};

function persist(version: number) {
  localStorage.setItem(
    'notification',
    JSON.stringify({ state: { notifications: [OLD_NOTIFICATION] }, version })
  );
}

beforeEach(() => {
  localStorage.clear();
  useNotificationStore.setState({ notifications: [], isSynced: false });
});

describe('persisted notifications', () => {
  test.each([0, 1])(
    'drops every notification saved as version %i',
    async (version) => {
      persist(version);

      await useNotificationStore.persist.rehydrate();

      expect(useNotificationStore.getState().notifications).toEqual([]);
    }
  );

  test('keeps the notifications saved as version 2', async () => {
    persist(2);

    await useNotificationStore.persist.rehydrate();

    expect(useNotificationStore.getState().notifications).toEqual([
      OLD_NOTIFICATION,
    ]);
  });
});

describe('syncing with swap history', () => {
  test('keeps the notifications whose swap is in swap history and drops the rest', () => {
    const kept = { ...OLD_NOTIFICATION, requestId: 'in-history' };
    const dropped = { ...OLD_NOTIFICATION, requestId: 'not-in-history' };
    useNotificationStore.setState({
      notifications: [kept, dropped] as never,
    });

    useNotificationStore
      .getState()
      .syncNotifications([
        createHistoryItem({ requestId: 'in-history' }),
        createHistoryItem({ requestId: 'other-swap' }),
      ]);

    expect(useNotificationStore.getState().notifications).toEqual([kept]);
    expect(useNotificationStore.getState().isSynced).toBe(true);
  });
});
