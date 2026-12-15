import type { ConnectedWallet } from '../..';
import type { RouteEventData, StepEventData } from '../../types';
import type { Asset } from 'rango-types';

import { useEffect } from 'react';

import { eventEmitter } from '../../services/eventEmitter';
import { useAppStore } from '../../store/AppStore';
import { useNotificationStore } from '../../store/notification';
import { WidgetEvents } from '../../types';

export function useSubscribeToWidgetEvents() {
  const setNotification = useNotificationStore.use.setNotification();
  const {
    connectedWallets,
    fetchBalances,
    customTokens: getCustomTokens,
  } = useAppStore();

  useEffect(() => {
    const handleStepEvent = (widgetEvent: StepEventData) => {
      const { event, step, transactionId, view } = widgetEvent;
      const confirmedQuote = view._storage.data;
      const swap = confirmedQuote.result.swaps[step - 1];
      const transaction = transactionId
        ? view._storage.transactions[transactionId]
        : undefined;

      /**
       * Determine if we should refetch balances:
       * - When a transaction is sent and it's not a prerequisite (an approval or a trustline).
       * - When a step succeeds.
       */
      const shouldRefetchBalance =
        (event.type === 'tx_execution' &&
          event.status === 'tx_sent' &&
          transaction?.data.type !== 'prerequisite') ||
        event.type === 'succeeded';

      if (swap && shouldRefetchBalance) {
        const fromBlockchain = swap.from.blockchain;
        const toBlockchain = swap.to.blockchain;
        const fetchBalanceAccounts: ConnectedWallet[] = [];

        /**
         * Find the connected wallet the confirmed quote selected for a blockchain:
         * the same wallet ID, address and chain.
         */
        const findSelectedAccount = (blockchain: string) => {
          const selectedWallet = confirmedQuote.selectedWallets[blockchain];
          if (!selectedWallet) {
            return undefined;
          }
          return connectedWallets.find(
            (connectedWallet) =>
              connectedWallet.address?.toLocaleLowerCase() ===
                selectedWallet.address?.toLocaleLowerCase() &&
              connectedWallet.walletType === selectedWallet.walletId &&
              connectedWallet.chain === blockchain
          );
        };

        const fromAccount = findSelectedAccount(fromBlockchain);
        if (fromAccount) {
          fetchBalanceAccounts.push(fromAccount);
        }

        // For a cross-chain swap, refresh the `to` blockchain's wallet too.
        if (fromBlockchain !== toBlockchain) {
          const toAccount = findSelectedAccount(toBlockchain);
          if (toAccount) {
            fetchBalanceAccounts.push(toAccount);
          }
        }

        if (fetchBalanceAccounts.length > 0) {
          const customTokens = getCustomTokens();
          const stepAssets: Asset[] = [
            {
              blockchain: fromBlockchain,
              address: swap.from.address,
              symbol: swap.from.symbol,
            },
            {
              blockchain: toBlockchain,
              address: swap.to.address,
              symbol: swap.to.symbol,
            },
          ];
          const selectedCustomTokens = stepAssets.filter((asset) =>
            customTokens.some(
              (token) =>
                token.blockchain === asset.blockchain &&
                token.address?.toLocaleLowerCase() ===
                  asset.address?.toLocaleLowerCase() &&
                token.symbol?.toLocaleLowerCase() ===
                  asset.symbol?.toLocaleLowerCase()
            )
          );

          void fetchBalances(fetchBalanceAccounts, {
            selectedCustomTokens,
            shouldFetchCustomTokens: selectedCustomTokens.length > 0,
          });
        }
      }

      setNotification(widgetEvent);
    };
    eventEmitter.on(WidgetEvents.StepEvent, handleStepEvent);
    return () => eventEmitter.off(WidgetEvents.StepEvent, handleStepEvent);
  }, [eventEmitter, connectedWallets]);

  useEffect(() => {
    const handleRouteEvent = (widgetEvent: RouteEventData) => {
      const { type } = widgetEvent.event;
      if (type === 'failed' || type === 'succeeded') {
        setNotification(widgetEvent);
      }
    };
    eventEmitter.on(WidgetEvents.RouteEvent, handleRouteEvent);
    return () => eventEmitter.off(WidgetEvents.RouteEvent, handleRouteEvent);
  }, [eventEmitter]);
}
