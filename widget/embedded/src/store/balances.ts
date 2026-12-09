import type { Balance, Wallet, WalletBalances } from '../types';
import type { Asset } from 'rango-types';

import BigNumber from 'bignumber.js';
import { create } from 'zustand';

import { BALANCE_SEPARATOR } from '../constants/wallets';

import createSelectors from './selectors';
import { createAssetKey, createBalanceKey } from './utils/wallets';

type WalletAddress = string;
type TokenAddress = string;
type TokenSymbol = string;
type BlockchainId = string;
/** format: `BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol` */
export type AssetKey =
  `${BlockchainId}${typeof BALANCE_SEPARATOR}${TokenAddress}${typeof BALANCE_SEPARATOR}${TokenSymbol}`;
/** format: `BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol${BALANCE_SEPARATOR}WalletAddress` */
export type BalanceKey =
  `${AssetKey}${typeof BALANCE_SEPARATOR}${WalletAddress}`;

export type IndexedBalances = {
  byKey: { [key: BalanceKey]: Balance };
  byAsset: { [key: AssetKey]: BalanceKey[] };
};

/*
 * Kept apart from the app store, so a balance update only re-renders the components showing balances,
 * not every component reading the app store.
 */
type BalancesState = {
  balances: IndexedBalances;
  loading: boolean;
  /** `false` when the host doesn't pass balances, so the widget doesn't show any. */
  provided: boolean;
  /** Ignores the balances of wallets that aren't connected. */
  setBalances: (
    walletBalances: WalletBalances | undefined,
    connectedWallets: Pick<Wallet, 'chain' | 'address'>[]
  ) => void;
};

const createAccountKey = (chain: string, address: string) =>
  `${chain}${BALANCE_SEPARATOR}${address}`;

export const useBalancesStore = createSelectors(
  create<BalancesState>()((set) => ({
    balances: { byKey: {}, byAsset: {} },
    loading: false,
    provided: false,
    setBalances: (walletBalances, connectedWallets) => {
      const connectedAccounts = new Set(
        connectedWallets.map((wallet) =>
          createAccountKey(wallet.chain, wallet.address)
        )
      );
      const byKey: IndexedBalances['byKey'] = {};
      const byAsset: IndexedBalances['byAsset'] = {};

      walletBalances?.balances.forEach((balance) => {
        if (
          !connectedAccounts.has(
            createAccountKey(balance.blockchain, balance.address)
          )
        ) {
          return;
        }
        const assetKey = createAssetKey({
          blockchain: balance.blockchain,
          address: balance.tokenAddress,
          symbol: balance.symbol,
        });
        const balanceKey = createBalanceKey(balance.address, assetKey);
        if (!byKey[balanceKey]) {
          (byAsset[assetKey] ||= []).push(balanceKey);
        }

        const amount = new BigNumber(balance.amount);
        byKey[balanceKey] = {
          amount: amount.toFixed(),
          decimals: balance.decimals,
          usdValue: balance.usdPrice
            ? amount.multipliedBy(balance.usdPrice).toFixed()
            : '',
        };
      });

      set({
        balances: { byKey, byAsset },
        loading: !!walletBalances?.loading,
        provided: !!walletBalances,
      });
    },
  }))
);

/**
 * When several connected wallets hold the token, the largest balance is returned.
 */
export function getBalanceFor(
  balances: IndexedBalances,
  token: Asset
): Balance | null {
  const balanceKeys = balances.byAsset[createAssetKey(token)] || [];
  let maxBalance: Balance | null = null;
  balanceKeys.forEach((balanceKey) => {
    const balance = balances.byKey[balanceKey];
    if (
      balance &&
      (!maxBalance ||
        new BigNumber(balance.amount).isGreaterThan(maxBalance.amount))
    ) {
      maxBalance = balance;
    }
  });
  return maxBalance;
}

/** Re-renders only when balances change. */
export function useGetBalanceFor() {
  const balances = useBalancesStore.use.balances();
  return (token: Asset) => getBalanceFor(balances, token);
}
