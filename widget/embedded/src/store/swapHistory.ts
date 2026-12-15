import type { HistoryItem } from '@rango-dev/sdk';

import { create } from 'zustand';

import { eventEmitter } from '../services/eventEmitter';
import { sdk } from '../services/sdk';

import createSelectors from './selectors';

interface SwapHistoryState {
  swaps: HistoryItem[];
  loading: boolean;
}

export const useSwapHistoryStore = createSelectors(
  create<SwapHistoryState>()(() => ({ swaps: [], loading: true }))
);

export async function loadSwapHistory() {
  const swaps = await sdk().history.getAll();
  swaps.sort((a, b) => b._queue.createdAt - a._queue.createdAt);
  useSwapHistoryStore.setState({ swaps, loading: false });
}

export async function deleteSwaps(requestIds: string[]) {
  for (const requestId of requestIds) {
    await sdk().delete(requestId);
  }
  await loadSwapHistory();
}

eventEmitter.on('changed', loadSwapHistory);
eventEmitter.on('loaded', loadSwapHistory);
