import { createContext, useContext } from 'react';

export type SwapMode = 'swap' | 'refuel';

type SwapModeContextType = {
  swapMode: SwapMode;
  isMultiMode: boolean;
};

export const SwapModeContext = createContext<SwapModeContextType>({
  swapMode: 'swap',
  isMultiMode: false,
});

export function useSwapMode(): {
  swapMode: SwapMode;
  isMultiMode: boolean;
} {
  const { swapMode, isMultiMode } = useContext(SwapModeContext);

  return { swapMode: swapMode, isMultiMode: isMultiMode };
}
