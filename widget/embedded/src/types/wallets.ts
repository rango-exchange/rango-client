import type { WalletType } from '@hub3js/core';
import type { WalletInfo } from '@rango-dev/ui';
import type { Asset } from 'rango-types';

export interface Wallet {
  chain: string;
  address: string;
  walletType: WalletType;
  isContractWallet?: boolean;
  derivationPath?: string;
}

export type Balance = {
  amount: string;
  decimals: number;
  usdValue: string | null;
};

export type Blockchain = string;
type TokenSymbol = string;
type Address = string;

/** `blockchain-symbol-Address` */
export type TokenHash = `${Blockchain}-${TokenSymbol}-${Address}`;

export type TokensBalance = {
  [key: TokenHash]: Balance;
};

export type WalletInfoWithExtra = WalletInfo;

export type WalletBalances = {
  address: string;
  blockchain: string;
  loading?: boolean;
  balances: {
    asset: Asset;
    /** Raw amount, not shifted by `decimals`. */
    amount: { amount: string; decimals: number };
    /** Falls back to the widget's token price. */
    usdPrice?: number | null;
  }[];
};
