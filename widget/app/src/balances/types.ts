import type { WalletBalances } from '@rango-dev/widget-embedded';
import type { Asset } from 'rango-types';

export type WalletAccount = { address: string; blockchain: string };

export type TokenBalance = WalletBalances['balances'][number];

export type CustomToken = Asset & { usdPrice?: number | null };

export type FetchBalancesOptions = {
  includeMainTokens?: boolean;
  customTokens?: CustomToken[];
};

export type BalancesStoreOptions = {
  apiKey: string;
  apiUrl?: string;
};

export interface BalancesStore {
  getSnapshot: () => WalletBalances;
  subscribe: (listener: () => void) => () => void;
  fetch: (
    accounts: WalletAccount[],
    options?: FetchBalancesOptions
  ) => Promise<void>;
  remove: (accounts: WalletAccount[]) => void;
  removeTokens: (tokens: Asset[]) => void;
}

export type { WalletBalances };
