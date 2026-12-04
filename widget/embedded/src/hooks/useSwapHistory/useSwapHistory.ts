import type { HistoryItem } from '@rango-dev/sdk';

import { useEffect, useState } from 'react';

import { eventEmitter } from '../../services/eventEmitter';
import { sdk } from '../../services/httpService';

/**
 * The Swap history, read from the SDK with no store: newest first by creation time.
 * It reads on mount and again on every `changed` and `loaded` event; `loading` stays true until the first read.
 * `refresh` reads again, e.g. after a delete, which emits nothing.
 */
export function useSwapHistory() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Not memoised: the effect runs once, so it subscribes and unsubscribes the same instance.
  const refresh = async () => {
    const swapHistory = await sdk().history.getAll();
    setItems(
      swapHistory.sort((a, b) => b._queue.createdAt - a._queue.createdAt)
    );
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
    eventEmitter.on('changed', refresh);
    eventEmitter.on('loaded', refresh);
    return () => {
      eventEmitter.off('changed', refresh);
      eventEmitter.off('loaded', refresh);
    };
  }, []);

  return { items, loading, refresh };
}
