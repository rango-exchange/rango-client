import type {
  BalancesStore,
  BalancesStoreOptions,
  TokenBalance,
  WalletAccount,
  WalletBalances,
} from './types';
import type { Asset } from 'rango-types';

import { RangoClient } from 'rango-sdk';

import { createTokenKey, createWalletKey, toTokenBalances } from './helpers';

const DEFAULT_API_URL = 'https://api.rango.exchange';

export function createBalancesStore(
  options: BalancesStoreOptions
): BalancesStore {
  const client = new RangoClient(
    options.apiKey,
    options.apiUrl || DEFAULT_API_URL
  );
  const wallets = new Map<string, TokenBalance[]>();
  const listeners = new Set<() => void>();
  let pendingRequests = 0;
  // Kept when a main tokens response replaces a wallet's balances.
  const customTokenKeys = new Set<string>();
  // Prices for balances the API returns without one.
  let metaUsdPrices = new Map<string, number>();
  const customTokenUsdPrices = new Map<string, number>();
  let metaRequest: Promise<void> | undefined;
  let snapshot: WalletBalances = { loading: false, balances: [] };
  let notifyScheduled = false;

  const scheduleNotify = () => {
    if (notifyScheduled) {
      return;
    }
    notifyScheduled = true;
    queueMicrotask(() => {
      notifyScheduled = false;
      snapshot = {
        loading: pendingRequests > 0,
        balances: Array.from(wallets.values()).flat(),
      };
      listeners.forEach((listener) => listener());
    });
  };

  const loadMetaUsdPrices = async () => {
    metaRequest ??= client
      .getAllMetadata()
      .then(({ tokens }) => {
        metaUsdPrices = new Map(
          tokens.map((token) => [createTokenKey(token), token.usdPrice ?? 0])
        );
      })
      .catch((error) => {
        metaRequest = undefined;
        console.error(error);
      });
    return metaRequest;
  };

  const getUsdPrice = (asset: Asset) => {
    const tokenKey = createTokenKey(asset);
    return (
      metaUsdPrices.get(tokenKey) ?? customTokenUsdPrices.get(tokenKey) ?? 0
    );
  };

  const updateWallet = (
    account: WalletAccount,
    update: (balances: TokenBalance[]) => TokenBalance[]
  ) => {
    const key = createWalletKey(account);
    wallets.set(key, update(wallets.get(key) ?? []));
    scheduleNotify();
  };

  const balanceTokenKey = (balance: TokenBalance) =>
    createTokenKey({
      blockchain: balance.blockchain,
      address: balance.tokenAddress,
      symbol: balance.symbol,
    });

  const fetchMainTokens = async (
    accounts: WalletAccount[],
    retryFailedWallets = true
  ) => {
    const [response] = await Promise.all([
      client.getWalletsDetails(accounts),
      loadMetaUsdPrices(),
    ]);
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
      const balances = toTokenBalances(account, wallet.balances, getUsdPrice);
      const fetchedTokenKeys = new Set(balances.map(balanceTokenKey));
      updateWallet(account, (current) => [
        ...balances,
        ...current.filter((balance) => {
          const tokenKey = balanceTokenKey(balance);
          return (
            customTokenKeys.has(tokenKey) && !fetchedTokenKeys.has(tokenKey)
          );
        }),
      ]);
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
        const assets = tokens
          .filter((token) => token.blockchain === account.blockchain)
          .map(({ blockchain, address, symbol }) => ({
            blockchain,
            address,
            symbol,
          }));
        if (assets.length === 0) {
          return;
        }
        try {
          const [{ balances }] = await Promise.all([
            client.getMultipleTokenBalance({
              assets,
              walletAddress: account.address,
            }),
            loadMetaUsdPrices(),
          ]);
          const requestedTokenKeys = new Set(assets.map(createTokenKey));
          const nextBalances = toTokenBalances(
            account,
            balances,
            getUsdPrice
          ).filter((balance) => parseFloat(balance.amount) !== 0);
          updateWallet(account, (current) => [
            ...current.filter(
              (balance) => !requestedTokenKeys.has(balanceTokenKey(balance))
            ),
            ...nextBalances,
          ]);
        } catch (error) {
          console.error(error);
        }
      })
    );

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    fetch: async (accounts, fetchOptions = {}) => {
      const { includeMainTokens = true, customTokens = [] } = fetchOptions;
      if (accounts.length === 0) {
        return;
      }
      customTokens.forEach((token) => {
        const tokenKey = createTokenKey(token);
        customTokenKeys.add(tokenKey);
        if (token.usdPrice) {
          customTokenUsdPrices.set(tokenKey, token.usdPrice);
        }
      });

      pendingRequests++;
      scheduleNotify();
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
        pendingRequests--;
        scheduleNotify();
      }
    },
    remove: (accounts) => {
      if (accounts.length === 0) {
        return;
      }
      accounts.forEach((account) => wallets.delete(createWalletKey(account)));
      scheduleNotify();
    },
    removeTokens: (tokens) => {
      if (tokens.length === 0) {
        return;
      }
      const tokenKeys = new Set(tokens.map(createTokenKey));
      tokenKeys.forEach((tokenKey) => {
        customTokenKeys.delete(tokenKey);
        customTokenUsdPrices.delete(tokenKey);
      });
      wallets.forEach((balances, walletKey) =>
        wallets.set(
          walletKey,
          balances.filter((balance) => !tokenKeys.has(balanceTokenKey(balance)))
        )
      );
      scheduleNotify();
    },
  };
}
