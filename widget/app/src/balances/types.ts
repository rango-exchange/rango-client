import type { WalletBalances } from '@rango-dev/widget-embedded';

export type WalletAccount = { address: string; blockchain: string };

export type BalancesStoreOptions = {
  apiKey: string;
  apiUrl?: string;
};

export interface BalancesStore {
  start: () => void;
  stop: () => void;
  getSnapshot: () => WalletBalances[];
  subscribe: (listener: () => void) => () => void;
}

export type { WalletBalances };
