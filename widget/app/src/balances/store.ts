import type {
  BalancesStore,
  BalancesStoreOptions,
  WalletAccount,
  WalletBalances,
} from './types';
import type { BalanceEventData } from '@rango-dev/widget-embedded';
import type { Asset } from 'rango-types';

import {
  BalanceEventTypes,
  widgetEventEmitter,
  WidgetEvents,
} from '@rango-dev/widget-embedded';
import { RangoClient } from 'rango-sdk';

import { createAssetKey, createWalletKey, toBalances } from './helpers';

const DEFAULT_API_URL = 'https://api.rango.exchange';

export function createBalancesStore(
  options: BalancesStoreOptions
): BalancesStore {
  const client = new RangoClient(
    options.apiKey,
    options.apiUrl || DEFAULT_API_URL
  );
  const wallets = new Map<string, WalletBalances>();
  const listeners = new Set<() => void>();
  // Overlapping requests: a wallet is loading until the last one ends.
  const pendingRequests = new Map<string, number>();
  // Kept when a main tokens response replaces a wallet's balances.
  const customAssetKeys = new Set<string>();
  let snapshot: WalletBalances[] = [];
  let notifyScheduled = false;

  const scheduleNotify = () => {
    if (notifyScheduled) {
      return;
    }
    notifyScheduled = true;
    queueMicrotask(() => {
      notifyScheduled = false;
      snapshot = Array.from(wallets.values());
      listeners.forEach((listener) => listener());
    });
  };

  const updateWallet = (
    account: WalletAccount,
    update: (wallet: WalletBalances) => Partial<WalletBalances>
  ) => {
    const key = createWalletKey(account);
    const wallet = wallets.get(key) ?? { ...account, balances: [] };
    wallets.set(key, { ...wallet, ...update(wallet) });
    scheduleNotify();
  };

  const setLoading = (accounts: WalletAccount[], isStarted: boolean) => {
    accounts.forEach((account) => {
      const key = createWalletKey(account);
      const count = (pendingRequests.get(key) ?? 0) + (isStarted ? 1 : -1);
      pendingRequests.set(key, count);
      if (isStarted ? count === 1 : count === 0) {
        updateWallet(account, () => ({ loading: isStarted }));
      }
    });
  };

  const fetchMainTokens = async (
    accounts: WalletAccount[],
    retryFailedWallets = true
  ) => {
    const response = await client.getWalletsDetails(accounts);
    const failedWallets: WalletAccount[] = [];

    response.wallets.forEach((wallet) => {
      const account = {
        address: wallet.address,
        blockchain: wallet.blockChain,
      };
      if (wallet.failed) {
        failedWallets.push(account);
        return;
      }
      const balances = toBalances(wallet.balances);
      const fetchedAssetKeys = new Set(
        balances.map((balance) => createAssetKey(balance.asset))
      );
      updateWallet(account, (current) => ({
        balances: [
          ...balances,
          ...current.balances.filter((balance) => {
            const assetKey = createAssetKey(balance.asset);
            return (
              customAssetKeys.has(assetKey) && !fetchedAssetKeys.has(assetKey)
            );
          }),
        ],
      }));
    });

    if (retryFailedWallets && failedWallets.length > 0) {
      await fetchMainTokens(failedWallets, false);
    }
  };

  const fetchCustomTokens = async (
    accounts: WalletAccount[],
    tokens: Asset[]
  ) =>
    Promise.all(
      accounts.map(async (account) => {
        const assets = tokens.filter(
          (token) => token.blockchain === account.blockchain
        );
        if (assets.length === 0) {
          return;
        }
        try {
          const { balances } = await client.getMultipleTokenBalance({
            assets,
            walletAddress: account.address,
          });
          const requestedAssetKeys = new Set(assets.map(createAssetKey));
          const nextBalances = toBalances(balances).filter(
            (balance) => parseFloat(balance.amount.amount) !== 0
          );
          updateWallet(account, (current) => ({
            balances: [
              ...current.balances.filter(
                (balance) =>
                  !requestedAssetKeys.has(createAssetKey(balance.asset))
              ),
              ...nextBalances,
            ],
          }));
        } catch (error) {
          console.error(error);
        }
      })
    );

  const handleBalanceEvent = async (event: BalanceEventData) => {
    if (event.type !== BalanceEventTypes.BALANCES_REQUESTED) {
      return;
    }
    const {
      wallets: accounts,
      includeMainTokens,
      customTokens,
    } = event.payload;
    customTokens.forEach((token) => customAssetKeys.add(createAssetKey(token)));

    setLoading(accounts, true);
    try {
      if (includeMainTokens) {
        await fetchMainTokens(accounts);
      }
      if (customTokens.length > 0) {
        await fetchCustomTokens(accounts, customTokens);
      }
    } catch (error) {
      console.error(`Request for fetching balances failed. cause: ${error}`);
    } finally {
      setLoading(accounts, false);
    }
  };

  return {
    start: () =>
      widgetEventEmitter.on(WidgetEvents.BalanceEvent, handleBalanceEvent),
    stop: () =>
      widgetEventEmitter.off(WidgetEvents.BalanceEvent, handleBalanceEvent),
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
