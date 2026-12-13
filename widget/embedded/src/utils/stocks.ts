import type { StocksToken } from '../types';
import type { Asset } from 'rango-sdk';

// Natives may come with an empty address; the widget meta uses `null`.
export function stocksTokenToAsset(token: StocksToken): Asset {
  return {
    blockchain: token.chain,
    symbol: token.symbol,
    address: token.address || null,
  };
}
