import type {
  BalancesStore,
  BalancesStoreOptions,
  TokenBalance,
  WalletAccount,
  WalletBalances,
} from './types';
import type { Asset } from 'rango-types';

import { createTokenKey, createWalletKey, toTokenBalances } from './helpers';
import { createBalancesService } from './service';

export function createBalancesStore(
  options: BalancesStoreOptions
): BalancesStore {
  const service = createBalancesService(options);
  const wallets = new Map<string, TokenBalance[]>();
  const connectedAccounts = new Set<string>();
  const listeners = new Set<() => void>();
  let pendingRequests = 0;
  // Kept when a main tokens response replaces a wallet's balances.
  const customTokenKeys = new Set<string>();
  const customTokenUsdPrices = new Map<string, number>();
  let snapshot: WalletBalances = { loading: false, balances: [] };

  const notify = () => {
    snapshot = {
      loading: pendingRequests > 0,
      balances: Array.from(wallets.values()).flat(),
    };
    listeners.forEach((listener) => listener());
  };

  const isConnected = (account: WalletAccount) =>
    connectedAccounts.has(createWalletKey(account));

  const getUsdPrice = (asset: Asset) =>
    service.getUsdPrice(asset) ??
    customTokenUsdPrices.get(createTokenKey(asset)) ??
    0;

  const balanceTokenKey = (balance: TokenBalance) =>
    createTokenKey({
      blockchain: balance.blockchain,
      address: balance.tokenAddress,
      symbol: balance.symbol,
    });

  // An account disconnected while its balances were being fetched gets none.
  const updateWallet = (
    account: WalletAccount,
    update: (balances: TokenBalance[]) => TokenBalance[]
  ) => {
    if (!isConnected(account)) {
      return;
    }
    const key = createWalletKey(account);
    wallets.set(key, update(wallets.get(key) ?? []));
  };

  const fetchMainTokens = async (
    accounts: WalletAccount[],
    retryFailedWallets = true
  ) => {
    const walletsDetails = await service.getWalletsDetails(accounts);
    const failedWallets: WalletAccount[] = [];

    walletsDetails.forEach((wallet) => {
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
    notify();

    if (retryFailedWallets && failedWallets.length > 0) {
      await fetchMainTokens(failedWallets.filter(isConnected), false);
    }
  };

  // One request per wallet address, for its custom tokens on all of its chains.
  const fetchCustomTokens = async (
    accounts: WalletAccount[],
    tokens: Asset[]
  ) => {
    const blockchainsByAddress = new Map<string, Set<string>>();
    accounts.forEach(({ address, blockchain }) => {
      const blockchains = blockchainsByAddress.get(address) ?? new Set();
      blockchains.add(blockchain);
      blockchainsByAddress.set(address, blockchains);
    });

    const results = await Promise.all(
      Array.from(blockchainsByAddress).map(async ([address, blockchains]) => {
        const assets = tokens
          .filter((token) => blockchains.has(token.blockchain))
          .map(({ blockchain, address, symbol }) => ({
            blockchain,
            address,
            symbol,
          }));
        if (assets.length === 0) {
          return null;
        }
        try {
          const balances = await service.getTokensBalances(address, assets);
          return { address, assets, balances };
        } catch (error) {
          console.error(error);
          return null;
        }
      })
    );

    results.forEach((result) => {
      if (!result) {
        return;
      }
      const requestedBlockchains = new Set(
        result.assets.map((asset) => asset.blockchain)
      );
      requestedBlockchains.forEach((blockchain) => {
        const account = { address: result.address, blockchain };
        const requestedTokenKeys = new Set(
          result.assets
            .filter((asset) => asset.blockchain === blockchain)
            .map(createTokenKey)
        );
        const nextBalances = toTokenBalances(
          account,
          result.balances.filter(
            (balance) => balance.asset.blockchain === blockchain
          ),
          getUsdPrice
        ).filter((balance) => parseFloat(balance.amount) !== 0);
        updateWallet(account, (current) => [
          ...current.filter(
            (balance) => !requestedTokenKeys.has(balanceTokenKey(balance))
          ),
          ...nextBalances,
        ]);
      });
    });
    notify();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setAccounts: (accounts) => {
      connectedAccounts.clear();
      accounts.forEach((account) =>
        connectedAccounts.add(createWalletKey(account))
      );
      let removed = false;
      Array.from(wallets.keys()).forEach((walletKey) => {
        if (!connectedAccounts.has(walletKey)) {
          wallets.delete(walletKey);
          removed = true;
        }
      });
      if (removed) {
        notify();
      }
    },
    fetch: async (accounts, fetchOptions = {}) => {
      const { includeMainTokens = true, customTokens = [] } = fetchOptions;
      const targetAccounts = accounts.filter(isConnected);
      if (targetAccounts.length === 0) {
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
      notify();
      try {
        if (includeMainTokens) {
          await fetchMainTokens(targetAccounts);
        }
        if (customTokens.length > 0) {
          await fetchCustomTokens(targetAccounts, customTokens);
        }
      } catch (error) {
        console.error(`Request for fetching balances failed. cause: ${error}`);
      } finally {
        pendingRequests--;
        notify();
      }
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
      notify();
    },
  };
}
