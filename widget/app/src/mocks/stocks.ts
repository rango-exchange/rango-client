import type { StocksConfig, StocksMeta } from '@rango-dev/widget-embedded';

import { SUGGESTED_TOKENS, TOKENIZED_ASSETS } from './stocksTokens';

const ISSUERS: StocksMeta['issuers'] = [
  {
    id: 1,
    info: {
      logo: '',
      name: 'xStocks',
      website: 'https://xstocks.com',
    },
    chains: ['SOLANA', 'ETH', 'ARBITRUM', 'BSC'],
  },
  {
    id: 2,
    info: {
      logo: 'https://cdn.ondo.finance/tokens/logos/tslaon_160x160.png',
      name: 'Ondo',
      website: 'https://ondo.finance',
    },
    chains: ['SOLANA', 'ETH', 'BSC'],
  },
];

const metaByTicker = new Map<string, StocksMeta>();

// Mocks the stocks endpoint (one meta per ticker), cached so the same ticker returns the same object.
export function getMockStocksMeta(ticker: string): StocksMeta {
  let meta = metaByTicker.get(ticker);
  if (!meta) {
    const tokenizedAssets = TOKENIZED_ASSETS.filter((token) =>
      token.symbol.toUpperCase().startsWith(ticker.toUpperCase())
    );
    meta = {
      tokenizedAssets,
      suggestedSourcesOrDestinationsTokens: SUGGESTED_TOKENS,
      issuers: ISSUERS.filter((issuer) =>
        tokenizedAssets.some((token) => token.issuerId === issuer.id)
      ),
    };
    metaByTicker.set(ticker, meta);
  }
  return meta;
}

export const STOCK_TICKERS = ['TSLA', 'AAPL', 'NVDA', 'SPY'];

// When closed, the market opens 6h 12m after page load.
const MOCK_MARKET_OPENS_IN_MS = 22_320_000;
const MOCK_NEXT_OPEN_AT = Date.now() + MOCK_MARKET_OPENS_IN_MS;

export function getMockMarket(isOpen: boolean): StocksConfig['market'] {
  return isOpen ? { isOpen } : { isOpen, nextOpenAt: MOCK_NEXT_OPEN_AT };
}

export const USDC_ARBITRUM = {
  blockchain: 'ARBITRUM',
  symbol: 'USDC',
  address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
};
