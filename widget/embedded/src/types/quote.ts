import type { SdkWarning } from '@rango-dev/sdk';
import type { Asset, RouteTag, RoutingResultType, SwapResult } from 'rango-sdk';

// The SDK warnings the widget shows for a quote.
export type QuoteSdkWarningType =
  | 'HIGH_VALUE_LOSS'
  | 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE'
  | 'UNKNOWN_PRICE'
  | 'INSUFFICIENT_SLIPPAGE'
  | 'HIGH_SLIPPAGE';

export type QuoteSdkWarning = SdkWarning<QuoteSdkWarningType>;

// The widget's own warning about the slippage setting; the SDK's `HIGH_SLIPPAGE` is about a quote.
export type HighSlippageSettingsWarning = { type: 'HIGH_SLIPPAGE' };

export type ConfirmSwapWarnings = {
  quote: QuoteSdkWarning | null;
  balance: { messages: string[] } | null;
};

export type SelectedQuote = {
  swaps: SwapResult[];
  requestId: string;
  outputAmount?: string;
  resultType?: RoutingResultType;
  tags?: RouteTag[];
  requestAmount: string;
  warnings: SdkWarning[];
};

export type QuoteInputs = {
  fromBlockchain: string | null;
  toBlockchain: string | null;
  fromToken: Asset | null;
  toToken: Asset | null;
  requestAmount: string;
};

export type UpdateQuoteInputs = (params: Partial<QuoteInputs>) => void;
