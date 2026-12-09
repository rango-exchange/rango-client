import type { BalancesStore, CustomToken, WalletAccount } from './types';
import type { StepEventData, UiEventData } from '@rango-dev/widget-embedded';

import {
  isApprovalTX,
  StepEventType,
  StepExecutionEventStatus,
  UiEventTypes,
  useWidget,
  widgetEventEmitter,
  WidgetEvents,
} from '@rango-dev/widget-embedded';
import { useEffect, useRef } from 'react';

import { createTokenKey, createWalletKey } from './helpers';

const isSameToken = (token: CustomToken, other: CustomToken) =>
  token.blockchain === other.blockchain &&
  token.address?.toLowerCase() === other.address?.toLowerCase() &&
  token.symbol.toLowerCase() === other.symbol.toLowerCase();

/**
 * Keeps the store's balances up to date on: a wallet connecting (or switching account), a swap transaction,
 * and a custom token being added. Must be used inside `WidgetProvider`.
 */
export function useBalancesUpdater(store: BalancesStore) {
  const { connectedWallets, customTokens } = useWidget();
  const customTokensRef = useRef(customTokens);
  customTokensRef.current = customTokens;
  const accountsRef = useRef<WalletAccount[]>([]);
  const previousCustomTokensRef = useRef(customTokens);

  const accounts = Array.from(
    new Map(
      connectedWallets.map((wallet) => {
        const account = { address: wallet.address, blockchain: wallet.chain };
        return [createWalletKey(account), account];
      })
    ).values()
  );
  const accountsKey = accounts.map(createWalletKey).sort().join(',');

  // The wallet event has no address and isn't fired on account switch, so connected wallets are diffed instead.
  useEffect(() => {
    const previousKeys = new Set(accountsRef.current.map(createWalletKey));
    const currentKeys = new Set(accounts.map(createWalletKey));
    const added = accounts.filter(
      (account) => !previousKeys.has(createWalletKey(account))
    );
    const removed = accountsRef.current.filter(
      (account) => !currentKeys.has(createWalletKey(account))
    );
    accountsRef.current = accounts;

    store.remove(removed);
    void store.fetch(added, { customTokens: customTokensRef.current });
  }, [store, accountsKey]);

  // Balances of deleted custom tokens are dropped; new ones are fetched on `customTokenAdded`.
  useEffect(() => {
    store.removeTokens(
      previousCustomTokensRef.current.filter(
        (previousToken) =>
          !customTokens.some((token) => isSameToken(token, previousToken))
      )
    );
    previousCustomTokensRef.current = customTokens;
  }, [store, customTokens.map(createTokenKey).join(',')]);

  useEffect(() => {
    const handleStepEvent = ({ event, step, route }: StepEventData) => {
      const isBalanceChanged =
        (event.type === StepEventType.TX_EXECUTION &&
          event.status === StepExecutionEventStatus.TX_SENT &&
          !isApprovalTX(step)) ||
        event.type === StepEventType.SUCCEEDED;
      if (!isBalanceChanged) {
        return;
      }

      const stepAccounts = [step.fromBlockchain, step.toBlockchain].flatMap(
        (blockchain) => {
          const wallet = route.wallets[blockchain];
          return wallet ? [{ address: wallet.address, blockchain }] : [];
        }
      );
      const stepTokens: CustomToken[] = [
        {
          blockchain: step.fromBlockchain,
          address: step.fromSymbolAddress,
          symbol: step.fromSymbol,
        },
        {
          blockchain: step.toBlockchain,
          address: step.toSymbolAddress,
          symbol: step.toSymbol,
        },
      ];

      void store.fetch(
        Array.from(
          new Map(
            stepAccounts.map((account) => [createWalletKey(account), account])
          ).values()
        ),
        {
          customTokens: customTokensRef.current.filter((token) =>
            stepTokens.some((stepToken) => isSameToken(token, stepToken))
          ),
        }
      );
    };

    const handleUiEvent = (event: UiEventData) => {
      if (event.type !== UiEventTypes.CUSTOM_TOKEN_ADDED) {
        return;
      }
      const { token } = event.payload;
      void store.fetch(
        accountsRef.current.filter(
          (account) => account.blockchain === token.blockchain
        ),
        { includeMainTokens: false, customTokens: [token] }
      );
    };

    widgetEventEmitter.on(WidgetEvents.StepEvent, handleStepEvent);
    widgetEventEmitter.on(WidgetEvents.UiEvent, handleUiEvent);
    return () => {
      widgetEventEmitter.off(WidgetEvents.StepEvent, handleStepEvent);
      widgetEventEmitter.off(WidgetEvents.UiEvent, handleUiEvent);
    };
  }, [store]);
}

export function BalancesUpdater(props: { store: BalancesStore }) {
  useBalancesUpdater(props.store);
  return null;
}
