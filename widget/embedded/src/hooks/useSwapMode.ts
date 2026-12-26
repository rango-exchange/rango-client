import type { AppStoreState } from '../store/slices/types';

import { createContext, useContext } from 'react';

import { AppStoreContext } from '../store/AppStore';

type PublicSwapMode = 'swap' | 'refuel';

// `stocks` is internal, enabled by `__UNSTABLE_OR_INTERNAL__.stocks`.
export type SwapMode = PublicSwapMode | 'stocks';

type SwapModeContextType = {
  swapMode: PublicSwapMode;
  isMultiMode: boolean;
};

export const SwapModeContext = createContext<SwapModeContextType>({
  swapMode: 'swap',
  isMultiMode: false,
});

function hasStocksConfig(state: AppStoreState) {
  return !!state.config.__UNSTABLE_OR_INTERNAL__?.stocks;
}

export function useSwapMode(): {
  swapMode: SwapMode;
  isMultiMode: boolean;
} {
  const { swapMode, isMultiMode } = useContext(SwapModeContext);
  const appStore = useContext(AppStoreContext);

  if (!appStore) {
    throw new Error('Missing AppStoreContext.Provider in the tree');
  }
  const isStocksEnabled = appStore(hasStocksConfig);

  return {
    swapMode: swapMode === 'swap' && isStocksEnabled ? 'stocks' : swapMode,
    isMultiMode,
  };
}
