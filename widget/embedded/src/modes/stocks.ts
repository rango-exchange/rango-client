import type { ModeStrategy, SwapItemType } from './types';
import type { TradeDirection } from '../store/quote';
import type { AppStoreState } from '../store/slices/types';
import type { Balance } from '../types';
import type { Asset, Token } from 'rango-sdk';

import { i18n } from '@lingui/core';
import BigNumber from 'bignumber.js';

// buy: crypto -> stocks, sell: stocks -> crypto
function listFor(type: SwapItemType, direction: TradeDirection) {
  return (type === 'source') === (direction === 'buy') ? 'crypto' : 'stocks';
}

function hasBalance(balance: Balance | null) {
  return !!balance && new BigNumber(balance.amount).isGreaterThan(0);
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

export const stocksStrategy: ModeStrategy = {
  allowCustomTokens: false,
  showTokenListTitle: false,
  blockchains: ({ store, type, direction }) => {
    const tokens = store.stocksTokens({ list: listFor(type, direction) });
    const blockchainNames = new Set(tokens.map((token) => token.blockchain));

    return store
      .blockchains()
      .filter((blockchain) => blockchainNames.has(blockchain.name));
  },
  tokenSections: ({ store, type, direction, blockchain, searchFor }) => {
    const tokens = store.stocksTokens({
      list: listFor(type, direction),
      searchFor,
      getBalanceFor: store.getBalanceFor,
    });
    function isOnSelectedBlockchain(token: Token) {
      return token.blockchain === blockchain?.name;
    }

    if (type === 'destination') {
      const ticker = store.config.__UNSTABLE_OR_INTERNAL__?.stocks?.ticker;
      return [
        {
          id: 'all',
          title:
            listFor(type, direction) === 'stocks' && ticker
              ? i18n.t('{ticker} stock tokens', { ticker })
              : undefined,
          tokens: blockchain ? tokens.filter(isOnSelectedBlockchain) : tokens,
        },
      ];
    }

    // Search covers the whole list, not only owned tokens.
    if (searchFor) {
      return [
        {
          id: 'all',
          tokens: blockchain ? tokens.filter(isOnSelectedBlockchain) : tokens,
        },
      ];
    }

    const ownedTokens = tokens.filter((token) =>
      hasBalance(store.getBalanceFor(token))
    );

    if (!blockchain) {
      if (ownedTokens.length) {
        return [{ id: 'all', tokens: ownedTokens }];
      }

      // No balances: the whole list, already filtered by the backend.
      return [{ id: 'all', tokens }];
    }

    if (!ownedTokens.length) {
      return [{ id: 'all', tokens: tokens.filter(isOnSelectedBlockchain) }];
    }

    return [
      {
        id: 'selected-chain',
        title: i18n.t('Your tokens on {blockchain}', {
          blockchain: blockchain.displayName,
        }),
        tokens: ownedTokens.filter(isOnSelectedBlockchain),
      },
      {
        id: 'other-chains',
        title: i18n.t('Your tokens on other networks'),
        tokens: ownedTokens.filter((token) => !isOnSelectedBlockchain(token)),
      },
    ];
  },
  tokenItem: ({ store, token }) => {
    const asset = store.findStocksAsset(token);
    const issuer = store.findStocksIssuer(token);

    return {
      name:
        [
          issuer?.info.name || token.name,
          asset
            ? i18n.t('{amount} liquidity', {
                amount: formatLiquidity(asset.liquidity),
              })
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
    };
  },
  title: ({ store, direction }) => {
    const ticker = store.config.__UNSTABLE_OR_INTERNAL__?.stocks?.ticker ?? '';

    if (direction === 'buy') {
      return ticker ? i18n.t('Buy {asset}', { asset: ticker }) : i18n.t('Buy');
    }
    return ticker ? i18n.t('Sell {asset}', { asset: ticker }) : i18n.t('Sell');
  },
  chainLabel: ({ store, token, blockchain }) => {
    const blockchainName = blockchain?.displayName || '';
    const issuer = token ? store.findStocksIssuer(token)?.info.name : undefined;

    return issuer && blockchainName
      ? `${issuer} · ${blockchainName}`
      : blockchainName;
  },
};

export function getInitialTradeDirection(
  store: AppStoreState,
  fromToken: Asset | undefined
): TradeDirection {
  const isStock = !!fromToken && !!store.findStocksAsset(fromToken);

  return isStock ? 'sell' : 'buy';
}

// The ticker's token with the most liquidity.
export function getDefaultStocksToken(store: AppStoreState): Token | undefined {
  function liquidityOf(token: Token) {
    return store.findStocksAsset(token)?.liquidity ?? 0;
  }

  return store
    .stocksTokens({ list: 'stocks' })
    .reduce<Token | undefined>(
      (best, token) =>
        !best || liquidityOf(token) > liquidityOf(best) ? token : best,
      undefined
    );
}
