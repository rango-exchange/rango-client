import type { ConfirmSwapWarnings, Wallet } from '../../types';
import type { AnySdkError, ExecutionOptions } from '@rango-dev/sdk';

/** What `execute()` needs to start the Swap of a confirmed quote. */
export type NewSwap = {
  requestId: string;
  options: ExecutionOptions;
};

export type ConfirmSwapFetchResult = {
  swap: NewSwap | null;
  error: AnySdkError | null;
  warnings: ConfirmSwapWarnings | null;
};

export type ConfirmSwap = {
  loading: boolean;
  fetch: (params: Params) => Promise<ConfirmSwapFetchResult>;
  cancelFetch: () => void;
};

export type Params = {
  selectedWallets: Wallet[];
  customDestination: string | null;
};
