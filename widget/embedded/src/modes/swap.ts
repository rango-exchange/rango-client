import type { CreateModeStrategy } from './types';

import { i18n } from '@lingui/core';

export const createSwapStrategy: CreateModeStrategy = ({ store }) => ({
  allowCustomTokens: true,
  showTokenListTitle: true,
  blockchains: ({ type }) => store.blockchains({ type }),
  tokens: ({ type, blockchain, searchFor }) =>
    store.tokens({
      type,
      blockchain: blockchain ?? '',
      searchFor,
      getBalanceFor: store.getBalanceFor,
    }),
  shouldSplitTokensByChain: () => false,
  tokenListTitle: () => undefined,
  tokenItem: () => null,
  title: () => store.config.title || i18n.t('Swap'),
  chainLabel: ({ blockchain }) => blockchain?.displayName || '',
});

export const createRefuelStrategy: CreateModeStrategy = (context) => ({
  ...createSwapStrategy(context),
  title: () => context.store.config.title || i18n.t('Refuel'),
});
