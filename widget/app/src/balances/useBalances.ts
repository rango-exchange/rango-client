import type { BalancesStoreOptions, WalletBalances } from './types';

import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { createBalancesStore } from './store';

export function useBalances(options: BalancesStoreOptions): WalletBalances[] {
  const { apiKey, apiUrl } = options;
  const store = useMemo(
    () => createBalancesStore({ apiKey, apiUrl }),
    [apiKey, apiUrl]
  );

  useEffect(() => {
    store.start();
    return store.stop;
  }, [store]);

  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
