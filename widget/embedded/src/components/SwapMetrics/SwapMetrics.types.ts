import type { QuoteSdkWarning, SelectedQuote } from '../../types';
import type { TokenData } from '../TokenList/TokenList.types';
import type { AnySdkError } from '@rango-dev/sdk';
import type { SwapResultAsset } from 'rango-sdk';

export interface PropTypes {
  quoteError: AnySdkError | null;
  quoteWarning: QuoteSdkWarning | null;
  fromToken: TokenData;
  toToken: TokenData;
  quote: SelectedQuote | null;
  loading: boolean;
}

export type Tokens = {
  to: TokenData | SwapResultAsset;
  from: TokenData | SwapResultAsset;
};

export type SlippageColorParams = {
  error: { quoteError: AnySdkError | null; slippageError: string | null };
  warning: {
    quoteWarning: QuoteSdkWarning | null;
    slippageWarning: string | null;
  };
  isDarkTheme: boolean;
};
