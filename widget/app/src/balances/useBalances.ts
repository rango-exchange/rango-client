import type { BalancesStore, WalletBalances } from './types';

import { useSyncExternalStore } from 'react';

export function useBalances(store: BalancesStore): WalletBalances {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
