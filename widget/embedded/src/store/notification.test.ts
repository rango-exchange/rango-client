import { beforeEach, describe, expect, test } from 'vitest';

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
  useNotificationStore.setState({ notifications: [] });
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
