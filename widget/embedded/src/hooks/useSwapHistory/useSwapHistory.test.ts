import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from '../../services/eventEmitter';
import { createFakeSdk, createHistoryItem } from '../../test-utils/fakeSdk';

import { useSwapHistory } from './useSwapHistory';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

const ids = (items: { _queue: { id: string } }[]) =>
  items.map(({ _queue }) => _queue.id);

describe('useSwapHistory', () => {
  let sdk: ReturnType<typeof createFakeSdk>;

  beforeEach(() => {
    sdk = createFakeSdk();
    fake.sdk = sdk;
  });

  afterEach(cleanup);

  test('is loading until the first read, then lists the swaps newest first', async () => {
    sdk.addHistoryItems(
      createHistoryItem({ requestId: 'middle', createdAt: 2000 }),
      createHistoryItem({ requestId: 'oldest', createdAt: 1000 }),
      createHistoryItem({ requestId: 'newest', createdAt: 3000 })
    );

    const { result } = renderHook(() => useSwapHistory());
    expect(result.current.loading).toBe(true);
    expect(result.current.items).toEqual([]);

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(ids(result.current.items)).toEqual(['newest', 'middle', 'oldest']);
  });

  test.each(['changed', 'loaded'] as const)(
    'reads again after a %s event',
    async (event) => {
      const { result } = renderHook(() => useSwapHistory());
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.items).toEqual([]);

      const item = createHistoryItem({ requestId: 'request-1' });
      sdk.addHistoryItems(item);
      act(() =>
        event === 'changed'
          ? eventEmitter.emit('changed', item)
          : eventEmitter.emit('loaded', undefined)
      );

      await waitFor(() =>
        expect(ids(result.current.items)).toEqual(['request-1'])
      );
    }
  );

  test('refresh reads again', async () => {
    const { result } = renderHook(() => useSwapHistory());
    await waitFor(() => expect(result.current.loading).toBe(false));

    sdk.addHistoryItems(createHistoryItem({ requestId: 'request-1' }));
    await act(async () => result.current.refresh());

    expect(ids(result.current.items)).toEqual(['request-1']);
  });

  test('stops reading after unmount', async () => {
    const { result, unmount } = renderHook(() => useSwapHistory());
    await waitFor(() => expect(result.current.loading).toBe(false));
    unmount();

    eventEmitter.emit('loaded', undefined);

    expect(sdk.history.getAll).toHaveBeenCalledTimes(1);
  });
});
