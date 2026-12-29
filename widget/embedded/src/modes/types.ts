import type { StocksTradeDirection } from '../store/quote';
import type { AppStoreState } from '../store/slices/types';
import type { BlockchainMeta, Token } from 'rango-sdk';

export type SwapItemType = 'source' | 'destination';

export type TokenItemOverrides = {
  // Shown instead of the token name (turns into the contract address on hover).
  name?: string;
};

export type ModeContext = {
  store: AppStoreState;
  stocksTradeDirection: StocksTradeDirection;
};

type TokensParams = {
  type: SwapItemType;
  searchFor: string;
};

// What differs between swap modes, so components ask the strategy instead of checking the mode.
export interface ModeStrategy {
  allowCustomTokens: boolean;
  showTokenListTitle: boolean;
  blockchains: (params: { type: SwapItemType }) => BlockchainMeta[];
  tokens: (
    params: TokensParams & { blockchain?: string; excludeBlockchain?: string }
  ) => Token[];
  // Whether the list is split into tokens on the selected chain and on other chains.
  shouldSplitTokensByChain: (params: TokensParams) => boolean;
  tokenListTitle: (params: TokensParams) => string | undefined;
  tokenItem: (params: { token: Token }) => TokenItemOverrides | null;
  title: (params: { fromToken: Token | null; toToken: Token | null }) => string;
  chainLabel: (params: {
    token: Token | null;
    blockchain: BlockchainMeta | null;
  }) => string;
}

export type CreateModeStrategy = (context: ModeContext) => ModeStrategy;
