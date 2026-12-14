import type { BalancesStoreOptions, WalletAccount } from './types';
import type { Asset, AssetAndAmount, WalletDetail } from 'rango-types';

import { RangoClient } from 'rango-sdk';

import { createTokenKey } from './helpers';

const DEFAULT_API_URL = 'https://api.rango.exchange';

export type BalancesService = ReturnType<typeof createBalancesService>;

/**
 * Rango API calls for balances. Prices come from the meta, for the balances returned without one.
 */
export function createBalancesService(options: BalancesStoreOptions) {
  const client = new RangoClient(
    options.apiKey,
    options.apiUrl || DEFAULT_API_URL
  );
  let usdPrices = new Map<string, number>();
  let usdPricesRequest: Promise<void> | undefined;

  const loadUsdPrices = async () => {
    usdPricesRequest ??= client
      .getAllMetadata()
      .then(({ tokens }) => {
        usdPrices = new Map(
          tokens.map((token) => [createTokenKey(token), token.usdPrice ?? 0])
        );
      })
      .catch((error) => {
        usdPricesRequest = undefined;
        console.error(error);
      });
    return usdPricesRequest;
  };

  return {
    getWalletsDetails: async (
      accounts: WalletAccount[]
    ): Promise<WalletDetail[]> => {
      const [response] = await Promise.all([
        client.getWalletsDetails(accounts),
        loadUsdPrices(),
      ]);
      return response.wallets;
    },
    getTokensBalances: async (
      walletAddress: string,
      assets: Asset[]
    ): Promise<AssetAndAmount[]> => {
      const [response] = await Promise.all([
        client.getMultipleTokenBalance({ assets, walletAddress }),
        loadUsdPrices(),
      ]);
      return response.balances ?? [];
    },
    getUsdPrice: (asset: Asset) => usdPrices.get(createTokenKey(asset)),
  };
}
