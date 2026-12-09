import type { AppStoreState } from './types';
import type { Wallet } from '../../types';
import type { Namespace } from '@hub3js/namespaces';

import { isAccountAndWalletMatched } from '../../utils/wallets';
import { keepLastUpdated } from '../middlewares/keepLastUpdated';

export interface ConnectedWallet extends Wallet {
  selected: boolean;
  namespace?: Namespace;
}

export interface WalletsSlice {
  connectedWallets: ConnectedWallet[];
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
   * Add new accounts to store.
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
}

export const createWalletsSlice = keepLastUpdated<AppStoreState, WalletsSlice>(
  (set, get) => ({
    connectedWallets: [],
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
  })
);
