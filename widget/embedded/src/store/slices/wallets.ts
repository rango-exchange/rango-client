import type { AppStoreState } from './types';
import type { Namespace } from '@hub3js/namespaces';
import type { Asset, Token } from 'rango-sdk';

import BigNumber from 'bignumber.js';

import { BALANCE_SEPARATOR } from '../../constants/wallets';
import {
  type Balance,
  BalanceEventTypes,
  type BalancesRequestedEventPayload,
  type Wallet,
  type WalletBalances,
} from '../../types';
import { emitBalanceEvent } from '../../utils/events';
import { isAccountAndWalletMatched } from '../../utils/wallets';
import { keepLastUpdated } from '../middlewares/keepLastUpdated';
import { createAssetKey, createBalanceKey } from '../utils/wallets';

type WalletAddress = string;
type TokenAddress = string;
type TokenSymbol = string;
type BlockchainId = string;
/** format: `BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol` */
export type AssetKey =
  `${BlockchainId}${typeof BALANCE_SEPARATOR}${TokenAddress}${typeof BALANCE_SEPARATOR}${TokenSymbol}`;
/** format: `BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol${BALANCE_SEPARATOR}WalletAddress` */
export type BalanceKey =
  `${BlockchainId}${typeof BALANCE_SEPARATOR}${TokenAddress}${typeof BALANCE_SEPARATOR}${TokenSymbol}${typeof BALANCE_SEPARATOR}${WalletAddress}`;

export type BalanceState = {
  [key: BalanceKey]: Balance;
};
export type AggregatedBalanceState = {
  [key: AssetKey]: BalanceKey[];
};

export interface ConnectedWallet extends Wallet {
  selected: boolean;
  namespace?: Namespace;
}

export interface WalletsSlice {
  _balances: BalanceState;
  _aggregatedBalances: AggregatedBalanceState;
  _balancesLoading: Record<string, true>;
  connectedWallets: ConnectedWallet[];
  fetchingWallets: boolean;
  lastUpdatedAt: number;

  addConnectedWallet: (
    accounts: Wallet[],
    namespace?: Namespace,
    derivationPath?: string
  ) => void;
  setWalletsAsSelected: (
    wallets: { walletType: string; chain: string }[]
  ) => void;
  /**
   * Add new accounts to store and request their balances.
   */
  newWalletConnected: (
    accounts: Wallet[],
    namespace?: Namespace,
    derivationPath?: string
  ) => void;
  disconnectNamespaces: (walletType: string, namespaces: Namespace[]) => void;
  disconnectWallet: (walletType: string) => void;
  _changeSelectedWalletIfNeededOnRemove: (
    walletType: string,
    options?: { namespaces?: Namespace[] }
  ) => void;
  clearConnectedWallet: () => void;
  requestBalances: (
    accounts: Pick<Wallet, 'address' | 'chain'>[],
    options: {
      reason: BalancesRequestedEventPayload['reason'];
      includeMainTokens?: boolean;
      customTokens?: Asset[];
    }
  ) => void;
  /** Ignores the balances of wallets that aren't connected. */
  setBalances: (walletsBalances?: WalletBalances[]) => void;
  getBalanceFor: (token: Token) => Balance | null;
}

const createAccountKey = (chain: string, address: string) =>
  `${chain}${BALANCE_SEPARATOR}${address}`;

export const createWalletsSlice = keepLastUpdated<AppStoreState, WalletsSlice>(
  (set, get) => ({
    _balances: {},
    _aggregatedBalances: {},
    _balancesLoading: {},
    connectedWallets: [],
    fetchingWallets: false,
    lastUpdatedAt: +new Date(),

    // Actions
    addConnectedWallet: (accounts, namespace, derivationPath) => {
      /*
       * When we are going to add a new account, there are two thing that can be happens:
       * 1. Wallet hasn't add yet.
       * 2. Wallet has added, and there are some more account that needs to added to connected wallet. consider we've added an ETH and Pol account, then we need to add Arb account later as well.
       *
       * For handling this, we need to only keep not-added-account, then only add those.
       *
       * Note:
       * The second option would be useful for hub particularly.
       */
      const connectedWallets = get().connectedWallets;
      const walletsNeedToBeAdded = accounts.filter(
        (account) =>
          !connectedWallets.some((connectedWallet) =>
            isAccountAndWalletMatched(account, connectedWallet)
          )
      );

      if (walletsNeedToBeAdded.length > 0) {
        const newConnectedWallets: ConnectedWallet[] = walletsNeedToBeAdded.map(
          (account) => {
            /*
             * When a wallet is connecting, we will check if there is any `selected` wallet before, if not, we will consider this new wallet as connected.
             * In this way, when user tries to swap, we selected a wallet by default and don't need to do an extra click in ConfirmWalletModal
             */
            const shouldMarkWalletAsSelected = !connectedWallets.some(
              (connectedWallet) =>
                connectedWallet.chain === account.chain &&
                connectedWallet.selected &&
                /**
                 * Sometimes, the connect function can be called multiple times for a particular wallet type when using the auto-connect feature.
                 * This check is there to make sure the chosen wallet doesn't end up unselected.
                 */
                connectedWallet.walletType !== account.walletType
            );

            return {
              address: account.address,
              chain: account.chain,
              isContractWallet: account.isContractWallet,
              walletType: account.walletType,
              selected: shouldMarkWalletAsSelected,
              namespace: namespace,
              derivationPath: derivationPath,
            };
          }
        );

        set((state) => {
          /*
           * If wallet connected before and only need to update the address we should remove the old value and then add new conncted value.
           * This scenario happens when user wants to change account inside the wallet.
           * So the assumption here is the wallet has only one active address for a blockchain at the moment.
           */
          const connectedWalletsWithoutSameWalletAndBlockchain =
            state.connectedWallets.filter((currentConnectedWallet) => {
              return !newConnectedWallets.some(
                (newConnectedWallet) =>
                  newConnectedWallet.walletType ===
                    currentConnectedWallet.walletType &&
                  newConnectedWallet.chain === currentConnectedWallet.chain
              );
            });

          return {
            connectedWallets: [
              ...connectedWalletsWithoutSameWalletAndBlockchain,
              ...newConnectedWallets,
            ],
          };
        });
      }
    },
    setWalletsAsSelected: (wallets) => {
      const nextConnectedWalletsWithUpdatedSelectedStatus =
        get().connectedWallets.map((connectedWallet) => {
          const walletSelected = !!wallets.find(
            (wallet) =>
              wallet.chain === connectedWallet.chain &&
              wallet.walletType !== connectedWallet.walletType &&
              connectedWallet.selected
          );
          const walletNotSelected = !!wallets.find(
            (wallet) =>
              wallet.chain === connectedWallet.chain &&
              wallet.walletType === connectedWallet.walletType &&
              !connectedWallet.selected
          );
          if (walletSelected) {
            return { ...connectedWallet, selected: false };
          } else if (walletNotSelected) {
            return { ...connectedWallet, selected: true };
          }

          return connectedWallet;
        });

      set({
        connectedWallets: nextConnectedWalletsWithUpdatedSelectedStatus,
      });
    },
    newWalletConnected: (accounts, namespace, derivationPath) => {
      const newAccount = accounts[0];
      if (!newAccount) {
        return;
      }

      get().addConnectedWallet(accounts, namespace, derivationPath);

      get().requestBalances(accounts, {
        reason: 'walletConnected',
        customTokens: get().customTokens(),
      });
    },
    disconnectNamespaces: (walletType, requestedNamesapces) => {
      const isTargetWalletExistsInConnectedWallets =
        get().connectedWallets.find(
          (wallet) => wallet.walletType === walletType
        );

      if (isTargetWalletExistsInConnectedWallets) {
        get()._changeSelectedWalletIfNeededOnRemove(walletType, {
          namespaces: requestedNamesapces,
        });

        const nextConnectedWallets = get().connectedWallets.filter(
          (connectedWallet) => {
            if (connectedWallet.namespace) {
              const targetWalletAndNamespace =
                connectedWallet.walletType === walletType &&
                requestedNamesapces.includes(connectedWallet.namespace);

              // If the wallet and namespace matched, we should filter it out.
              return !targetWalletAndNamespace;
            }
            /*
             * if a connected wallet hasn't `namesapce`, it means it legacy.
             * legacy will not reach this method, but for we check anyways
             */
            return true;
          }
        );

        set({
          connectedWallets: nextConnectedWallets,
        });
      }
    },
    disconnectWallet: (walletType) => {
      const isTargetWalletExistsInConnectedWallets =
        get().connectedWallets.find(
          (wallet) => wallet.walletType === walletType
        );
      if (isTargetWalletExistsInConnectedWallets) {
        get()._changeSelectedWalletIfNeededOnRemove(walletType);

        // Remove target wallet from connectedWallets
        const nextConnectedWallets = get().connectedWallets.filter(
          (connectedWallet) => connectedWallet.walletType !== walletType
        );

        set({
          connectedWallets: nextConnectedWallets,
        });
      }
    },
    /*
     * If we are disconnecting a wallet that has `selected` for some blockchains,
     * For those blockchains we will fallback to first connected wallet
     * which means selected wallet will change.
     */
    _changeSelectedWalletIfNeededOnRemove: (walletType, options) => {
      let connectedWallets = get().connectedWallets;

      if (options?.namespaces && options.namespaces.length > 0) {
        connectedWallets = connectedWallets.filter(
          (connectedWallet) =>
            !!connectedWallet.namespace &&
            options.namespaces?.includes(connectedWallet.namespace)
        );
      }

      let targetWalletWasSelectedForBlockchains = connectedWallets
        .filter(
          (connectedWallet) =>
            connectedWallet.selected &&
            connectedWallet.walletType === walletType
        )
        .map((connectedWallet) => connectedWallet.chain);

      if (targetWalletWasSelectedForBlockchains.length > 0) {
        const nextConnectedWallets = get().connectedWallets.map(
          (connectedWallet) => {
            if (
              targetWalletWasSelectedForBlockchains.includes(
                connectedWallet.chain
              )
            ) {
              targetWalletWasSelectedForBlockchains =
                targetWalletWasSelectedForBlockchains.filter(
                  (blockchain) => blockchain !== connectedWallet.chain
                );
              return {
                ...connectedWallet,
                selected: true,
              };
            }

            return connectedWallet;
          }
        );

        set({
          connectedWallets: nextConnectedWallets,
        });
      }
    },
    clearConnectedWallet: () => set({ connectedWallets: [] }),
    requestBalances: (accounts, options) => {
      const { reason, includeMainTokens = true, customTokens = [] } = options;
      const wallets = new Map<
        string,
        { address: string; blockchain: string }
      >();
      accounts.forEach((account) =>
        wallets.set(createAccountKey(account.chain, account.address), {
          address: account.address,
          blockchain: account.chain,
        })
      );
      if (wallets.size === 0) {
        return;
      }
      const blockchains = new Set(accounts.map((account) => account.chain));

      emitBalanceEvent({
        type: BalanceEventTypes.BALANCES_REQUESTED,
        payload: {
          wallets: Array.from(wallets.values()),
          includeMainTokens,
          customTokens: customTokens
            .filter((token) => blockchains.has(token.blockchain))
            .map(({ blockchain, address, symbol }) => ({
              blockchain,
              address,
              symbol,
            })),
          reason,
        },
      });
    },
    setBalances: (walletsBalances = []) => {
      const connectedAccounts = new Set(
        get().connectedWallets.map((wallet) =>
          createAccountKey(wallet.chain, wallet.address)
        )
      );
      const findToken = get().findToken;
      const _balances: BalanceState = {};
      const _aggregatedBalances: AggregatedBalanceState = {};
      const _balancesLoading: Record<string, true> = {};

      walletsBalances.forEach((wallet) => {
        if (
          !connectedAccounts.has(
            createAccountKey(wallet.blockchain, wallet.address)
          )
        ) {
          return;
        }
        if (wallet.loading) {
          _balancesLoading[wallet.blockchain] = true;
        }

        wallet.balances.forEach(({ asset, amount, usdPrice }) => {
          const balanceKey = createBalanceKey(wallet.address, asset);
          if (!_balances[balanceKey]) {
            (_aggregatedBalances[createAssetKey(asset)] ||= []).push(
              balanceKey
            );
          }

          const price = usdPrice ?? findToken(asset)?.usdPrice;
          _balances[balanceKey] = {
            amount: amount.amount,
            decimals: amount.decimals,
            usdValue: price
              ? new BigNumber(price).multipliedBy(amount.amount).toString()
              : '',
          };
        });
      });

      set({
        _balances,
        _aggregatedBalances,
        _balancesLoading,
        fetchingWallets: Object.keys(_balancesLoading).length > 0,
      });
    },
    getBalanceFor: (token) => {
      const balances = get()._balances;

      /*
       * The old implementation wasn't considering user's address.
       * it can be problematic when two separate address has same token, both of them will override on same key.
       *
       * For keeping the same behavior, here we pick the most amount and also will not consider user's address in key.
       */

      // Note: balance key is created using asset key + wallet address
      const assetKey = createAssetKey(token);
      const targetBalanceKeys = get()._aggregatedBalances[assetKey] || [];

      if (targetBalanceKeys.length === 0 || !targetBalanceKeys[0]) {
        return null;
      }
      const targetKey = targetBalanceKeys[0];
      if (targetBalanceKeys.length === 1 && balances[targetKey]) {
        return balances[targetKey];
      }

      // If there are multiple balances for an specific token, we pick the maximum.
      const firstTargetBalance = balances[targetBalanceKeys[0]];
      if (!firstTargetBalance) {
        return null;
      }
      let maxBalance: Balance = firstTargetBalance;
      targetBalanceKeys.forEach((targetBalanceKey) => {
        const currentBalance = balances[targetBalanceKey];
        if (!currentBalance) {
          return;
        }
        const currentBalanceAmount = new BigNumber(currentBalance.amount);
        const prevBalanceAmount = new BigNumber(maxBalance.amount);

        if (currentBalanceAmount.isGreaterThan(prevBalanceAmount)) {
          maxBalance = currentBalance;
        }
      });
      return maxBalance;
    },
  })
);
