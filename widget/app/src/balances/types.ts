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
  /** The connected accounts. Balances of other accounts are dropped and never set. */
  setAccounts: (accounts: WalletAccount[]) => void;
  fetch: (
    accounts: WalletAccount[],
    options?: FetchBalancesOptions
  ) => Promise<void>;
  removeTokens: (tokens: Asset[]) => void;
}

export type { WalletBalances };
