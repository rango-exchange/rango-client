import type { TradeDirection } from '../store/quote';
import type { AppStoreState } from '../store/slices/types';
import type { BlockchainMeta, Token } from 'rango-sdk';

export type SwapItemType = 'source' | 'destination';

export type TokenListSection = {
  id: string;
  title?: string;
  tokens: Token[];
};

export type TokenItemOverrides = {
  // Shown instead of the token name (turns into the contract address on hover).
  name?: string;
};

export type TradingBlock = {
  buttonTitle: string;
  warning: string;
};

export type ModeContext = {
  store: AppStoreState;
  direction: TradeDirection;
};

// What differs between swap modes, so components ask the strategy instead of checking the mode.
export interface ModeStrategy {
  allowCustomTokens: boolean;
  showTokenListTitle: boolean;
  blockchains: (ctx: ModeContext & { type: SwapItemType }) => BlockchainMeta[];
  tokenSections: (
    ctx: ModeContext & {
      type: SwapItemType;
      blockchain?: BlockchainMeta | null;
      searchFor: string;
    }
  ) => TokenListSection[];
  tokenItem: (ctx: ModeContext & { token: Token }) => TokenItemOverrides | null;
  title: (
    ctx: ModeContext & { fromToken: Token | null; toToken: Token | null }
  ) => string;
  chainLabel: (
    ctx: ModeContext & {
      token: Token | null;
      blockchain: BlockchainMeta | null;
    }
  ) => string;
  tradingBlock: (ctx: ModeContext & { now: number }) => TradingBlock | null;
}
