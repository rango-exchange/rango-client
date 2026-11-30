/* eslint-disable @typescript-eslint/prefer-enum-initializers */

import type { SdkWarning } from '@rango-dev/sdk';
import type { PriceImpactWarningLevel } from '@rango-dev/ui';
import type BigNumber from 'bignumber.js';
import type {
  Asset,
  BlockchainValidationStatus,
  RouteTag,
  RoutingResultType,
  SwapResult,
} from 'rango-sdk';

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

export enum QuoteErrorType {
  NO_RESULT,
  REQUEST_FAILED,
  REQUEST_CANCELED,
  BRIDGE_LIMIT,
  INSUFFICIENT_SLIPPAGE,
}

export type NoResultError = {
  type: QuoteErrorType.NO_RESULT;
  diagnosisMessage?: string;
};

export type BridgeLimitError = {
  type: QuoteErrorType.BRIDGE_LIMIT;
  swap: SwapResult;
  recommendation: string;
  fromAmountRangeError: string;
};

export type InsufficientSlippageError = {
  type: QuoteErrorType.INSUFFICIENT_SLIPPAGE;
  recommendedSlippages: RecommendedSlippages | null;
  minRequiredSlippage: string | null;
};

export type QuoteRequestFailed = {
  type: QuoteErrorType.REQUEST_FAILED;
  diagnosisMessage?: string;
};
export type QuoteRequestCanceled = { type: QuoteErrorType.REQUEST_CANCELED };

export type QuoteError =
  | NoResultError
  | BridgeLimitError
  | InsufficientSlippageError
  | QuoteRequestFailed
  | QuoteRequestCanceled;

export enum QuoteWarningType {
  HIGH_VALUE_LOSS,
  UNKNOWN_PRICE,
  INSUFFICIENT_SLIPPAGE,
  HIGH_SLIPPAGE,
  EXCESSIVE_OUTPUT_AMOUNT_CHANGE,
}

export type RecommendedSlippages = Record<number, string>;

export type InsufficientSlippageWarning = {
  type: QuoteWarningType.INSUFFICIENT_SLIPPAGE;
  recommendedSlippages: RecommendedSlippages | null;
  minRequiredSlippage: string | null;
};

export type HighSlippageWarning = {
  type: QuoteWarningType.HIGH_SLIPPAGE;
  slippage: string | null;
};

export type HighValueLossWarning = {
  type: QuoteWarningType.HIGH_VALUE_LOSS;
  warningLevel: PriceImpactWarningLevel;
  inputUsdValue: BigNumber;
  outputUsdValue: BigNumber;
  totalFee: BigNumber;
  priceImpact: number;
};

export type UnknownPriceWarning = {
  type: QuoteWarningType.UNKNOWN_PRICE;
};

export type ExcessiveOutputAmountChange = {
  type: QuoteWarningType.EXCESSIVE_OUTPUT_AMOUNT_CHANGE;
  usdValueChange: number;
  percentageChange: number | null;
};

export type QuoteWarning =
  | HighValueLossWarning
  | ExcessiveOutputAmountChange
  | UnknownPriceWarning
  | InsufficientSlippageWarning
  | HighSlippageWarning;

export type ConfirmSwapWarnings = {
  quote: QuoteWarning | null;
  balance: { messages: string[] } | null;
};

export type QuoteResponse = {
  requestId: string;
  swaps?: SwapResult[];
  diagnosisMessages: string[] | null;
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

// TEMPORARY: the legacy confirm's quote.
export type LegacyConfirmedQuote = SelectedQuote & {
  validationStatus: BlockchainValidationStatus[] | null;
};

export type QuoteErrorResponse = {
  message: string;
  options: QuoteError;
};

export type QuoteInputs = {
  fromBlockchain: string | null;
  toBlockchain: string | null;
  fromToken: Asset | null;
  toToken: Asset | null;
  requestAmount: string;
};

export type UpdateQuoteInputs = (params: Partial<QuoteInputs>) => void;
