// A token reference; full token data (logo, decimals, price) comes from the widget meta.
export type StocksToken = {
  chain: string;
  // `null` for native tokens.
  address: string | null;
  symbol: string;
};

/**
 * @property {string} address - Stock tokens are never native, so they always have an address.
 * @property {number} issuerId - Matches `StocksIssuer.id`.
 * @property {number} liquidity - Liquidity in USD.
 */
export type StocksTokenizedAsset = Omit<StocksToken, 'address'> & {
  address: string;
  issuerId: number;
  liquidity: number;
};

export type StocksIssuer = {
  id: number;
  info: {
    logo: string;
    name: string;
    website: string;
  };
  chains: string[];
};

/**
 * The stocks endpoint response for one ticker.
 *
 * @property {StocksTokenizedAsset[]} tokenizedAssets - The stocks side.
 * @property {StocksToken[]} suggestedSourcesOrDestinationsTokens - Native and stable coins: the crypto side.
 */
export type StocksMeta = {
  tokenizedAssets: StocksTokenizedAsset[];
  issuers: StocksIssuer[];
  suggestedSourcesOrDestinationsTokens: StocksToken[];
};
