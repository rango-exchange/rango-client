import type { CreateModeStrategy, SwapItemType } from './types';
import type { StocksTradeDirection } from '../store/quote';
import type { AppStoreState } from '../store/slices/types';
import type { Asset, Token } from 'rango-sdk';

import { i18n } from '@lingui/core';
import BigNumber from 'bignumber.js';

import { areTokensEqual } from '../utils/wallets';

// buy: crypto -> stocks, sell: stocks -> crypto
function listFor(type: SwapItemType, direction: StocksTradeDirection) {
  return (type === 'source') === (direction === 'buy')
    ? 'suggestedTokens'
    : 'tokenizedAssets';
}

function isOwned(store: AppStoreState, token: Token) {
  const balance = store.getBalanceFor(token);
  return !!balance && new BigNumber(balance.amount).isGreaterThan(0);
}

// The source shows only owned tokens, unless the user owns none of them or is searching.
function shouldShowOnlyOwnedTokens(
  store: AppStoreState,
  type: SwapItemType,
  direction: StocksTradeDirection,
  searchFor: string
) {
  return (
    type === 'source' &&
    !searchFor &&
    store
      .stocksTokens({ type: listFor(type, direction) })
      .some((token) => isOwned(store, token))
  );
}

const compactUsdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

const MIN_SHOWN_LIQUIDITY_USD = 50_000;

function formatLiquidity(liquidityUsd: number) {
  return liquidityUsd < MIN_SHOWN_LIQUIDITY_USD
    ? `<${compactUsdFormatter.format(MIN_SHOWN_LIQUIDITY_USD)}`
    : compactUsdFormatter.format(liquidityUsd);
}

export const createStocksStrategy: CreateModeStrategy = ({
  store,
  stocksTradeDirection,
}) => ({
  allowCustomTokens: false,
  showTokenListTitle: false,
  blockchains: ({ type }) => {
    const tokens = store.stocksTokens({
      type: listFor(type, stocksTradeDirection),
    });
    const blockchainNames = new Set(tokens.map((token) => token.blockchain));

    return store
      .blockchains()
      .filter((blockchain) => blockchainNames.has(blockchain.name));
  },
  tokens: ({ type, searchFor, blockchain, excludeBlockchain }) => {
    const tokens = store
      .stocksTokens({
        type: listFor(type, stocksTradeDirection),
        searchFor,
        blockchain,
      })
      .filter((token) => token.blockchain !== excludeBlockchain);

    return shouldShowOnlyOwnedTokens(
      store,
      type,
      stocksTradeDirection,
      searchFor
    )
      ? tokens.filter((token) => isOwned(store, token))
      : tokens;
  },
  shouldSplitTokensByChain: ({ type, searchFor }) =>
    shouldShowOnlyOwnedTokens(store, type, stocksTradeDirection, searchFor),
  tokenListTitle: ({ type }) => {
    const ticker = store.config.__UNSTABLE_OR_INTERNAL__?.stocks?.ticker;
    return listFor(type, stocksTradeDirection) === 'tokenizedAssets' && ticker
      ? i18n.t('{ticker} stock tokens', { ticker })
      : undefined;
  },
  tokenItem: ({ token }) => {
    const stocksToken = store.stocksToken(token);
    const issuer = store.stocksIssuer(token);

    return {
      name:
        [
          issuer?.info.name || token.name,
          stocksToken
            ? i18n.t('{amount} liquidity', {
                amount: formatLiquidity(stocksToken.liquidity),
              })
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
    };
  },
  title: () => {
    const ticker = store.config.__UNSTABLE_OR_INTERNAL__?.stocks?.ticker ?? '';

    if (stocksTradeDirection === 'buy') {
      return ticker ? i18n.t('Buy {asset}', { asset: ticker }) : i18n.t('Buy');
    }
    return ticker ? i18n.t('Sell {asset}', { asset: ticker }) : i18n.t('Sell');
  },
  chainLabel: ({ token, blockchain }) => {
    const blockchainName = blockchain?.displayName || '';
    // Crypto tokens have no issuer; only stock tokens show one.
    const issuer = token ? store.stocksIssuer(token)?.info.name : undefined;

    return issuer && blockchainName
      ? `${issuer} · ${blockchainName}`
      : blockchainName;
  },
});

function isSuggestedToken(store: AppStoreState, token: Asset) {
  return store
    .stocksTokens({ type: 'suggestedTokens' })
    .some((suggestedToken) => areTokensEqual(suggestedToken, token));
}

// A stock in the source means sell, in the destination buy; otherwise the direction is kept.
function getStocksTradeDirection(
  store: AppStoreState,
  tokens: { fromToken: Asset | null; toToken: Asset | null },
  currentDirection: StocksTradeDirection
): StocksTradeDirection {
  if (tokens.fromToken && store.stocksToken(tokens.fromToken)) {
    return 'sell';
  }
  if (tokens.toToken && store.stocksToken(tokens.toToken)) {
    return 'buy';
  }
  return currentDirection;
}

// The ticker's token with the most liquidity.
function getDefaultStocksToken(store: AppStoreState): Token | undefined {
  function liquidityOf(token: Token) {
    return store.stocksToken(token)?.liquidity ?? 0;
  }

  return store
    .stocksTokens({ type: 'tokenizedAssets' })
    .reduce<Token | undefined>(
      (best, token) =>
        !best || liquidityOf(token) > liquidityOf(best) ? token : best,
      undefined
    );
}

// The host's token if it's in the ticker, else the selected one if it still is, else the most liquid.
function selectStocksToken(
  store: AppStoreState,
  tokens: { configToken?: Asset; selectedToken: Token | null }
): Token | undefined {
  const { configToken, selectedToken } = tokens;
  const hostToken =
    configToken && store.stocksToken(configToken)
      ? store.findToken(configToken)
      : undefined;
  if (hostToken) {
    return hostToken;
  }
  if (selectedToken && store.stocksToken(selectedToken)) {
    return selectedToken;
  }
  return getDefaultStocksToken(store);
}

// The host's token if it's a suggested token, else null to clear the side.
function selectCryptoToken(
  store: AppStoreState,
  configToken?: Asset
): Token | null {
  return (
    (configToken &&
      isSuggestedToken(store, configToken) &&
      store.findToken(configToken)) ||
    null
  );
}

export type StocksSelection = {
  fromToken: Token | null;
  toToken: Token | null;
  direction: StocksTradeDirection;
};

/**
 * Keeps both sides valid: the stock side holds a token of the ticker, the crypto side a suggested token.
 * With `fillStocksSide` (on load, ticker or config change) an empty stock side is filled too.
 * Returns the new direction, and the tokens to replace (`undefined` = keep).
 */
export function resolveStocksSelection(
  store: AppStoreState,
  current: StocksSelection,
  config: { fromToken?: Asset; toToken?: Asset },
  options: { fillStocksSide: boolean }
): {
  direction: StocksTradeDirection;
  fromToken?: Token | null;
  toToken?: Token | null;
} {
  const direction = getStocksTradeDirection(store, current, current.direction);
  const isSell = direction === 'sell';
  const stocksSide = isSell ? 'fromToken' : 'toToken';
  const cryptoSide = isSell ? 'toToken' : 'fromToken';
  const result: ReturnType<typeof resolveStocksSelection> = { direction };

  const stocksSideToken = current[stocksSide];
  const isStocksSideInvalid =
    !!stocksSideToken && !store.stocksToken(stocksSideToken);
  if (isStocksSideInvalid || options.fillStocksSide) {
    const stocksToken =
      selectStocksToken(store, {
        configToken: config[stocksSide],
        selectedToken: isStocksSideInvalid ? null : stocksSideToken,
      }) ?? null;
    const isSameToken =
      !!stocksToken &&
      !!stocksSideToken &&
      areTokensEqual(stocksToken, stocksSideToken);
    if (!isSameToken && (stocksToken || isStocksSideInvalid)) {
      result[stocksSide] = stocksToken;
    }
  }

  const cryptoSideToken = current[cryptoSide];
  if (cryptoSideToken && !isSuggestedToken(store, cryptoSideToken)) {
    result[cryptoSide] = selectCryptoToken(store, config[cryptoSide]);
  }

  return result;
}
