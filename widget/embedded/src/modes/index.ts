import type { ModeStrategy } from './types';

import { useSwapMode } from '../hooks/useSwapMode';
import { useAppStore } from '../store/AppStore';
import { useQuoteStore } from '../store/quote';

import { createStocksStrategy } from './stocks';
import { createRefuelStrategy, createSwapStrategy } from './swap';

export type {
  ModeContext,
  ModeStrategy,
  SwapItemType,
  TokenItemOverrides,
} from './types';
export type { StocksSelection } from './stocks';
export { resolveStocksSelection } from './stocks';

const strategies = {
  swap: createSwapStrategy,
  refuel: createRefuelStrategy,
  stocks: createStocksStrategy,
};

export function useModeStrategy(): ModeStrategy {
  const { swapMode } = useSwapMode();
  const store = useAppStore();
  const stocksTradeDirection = useQuoteStore().use.stocksTradeDirection();

  return strategies[swapMode]({ store, stocksTradeDirection });
}
