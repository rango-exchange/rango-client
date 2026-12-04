import type { QuoteSdkWarning } from '../types';
import type { AnySdkError, SdkWarning } from '@rango-dev/sdk';
import type { SwapResult } from 'rango-sdk';

import { SdkError } from '@rango-dev/sdk';

/* Raw SDK errors and warnings, as the quote components receive them. */

export const UNKNOWN_SLIPPAGE_TEXT =
  "The slippage couldn't be calculated at the moment. Refreshing the route may fix the problem";

export function unknownSlippageError(swapIndex: number): AnySdkError {
  return new SdkError('UNKNOWN_SLIPPAGE', 'sdk text', {
    metadata: { swapIndex },
  });
}

export function bridgeLimitError(
  swap: SwapResult,
  limit: 'MIN' | 'MAX',
  limitValue: string,
  exclusive = false
): AnySdkError {
  return new SdkError('BRIDGE_LIMIT', 'sdk text', {
    metadata: { swap, limit, limitValue, exclusive },
  });
}

export function noResultError(): AnySdkError {
  return new SdkError('NO_RESULT', 'sdk text', {
    metadata: {},
  });
}

export function insufficientSlippage(
  recommendedSlippages: { swapIndex: number; slippage: string }[],
  minRequiredSlippage: string
): SdkWarning<'INSUFFICIENT_SLIPPAGE'> {
  return {
    type: 'INSUFFICIENT_SLIPPAGE',
    message: 'sdk text',
    metadata: { recommendedSlippages, minRequiredSlippage },
  };
}

// Neither the fees in `swap()` nor the token prices add up to this.
export const SDK_TOTAL_FEE = 7.25;

export const WARNINGS = {
  HIGH_VALUE_LOSS: {
    type: 'HIGH_VALUE_LOSS',
    message: 'sdk text',
    metadata: {
      inputUsdValue: 3000,
      outputUsdValue: 2000,
      priceImpact: -33.33,
      totalFee: SDK_TOTAL_FEE,
      warningLevel: 'high',
    },
  },
  UNKNOWN_PRICE: {
    type: 'UNKNOWN_PRICE',
    message: 'sdk text',
  },
  INSUFFICIENT_SLIPPAGE: insufficientSlippage(
    [{ swapIndex: 0, slippage: '3' }],
    '3'
  ),
  HIGH_SLIPPAGE: {
    type: 'HIGH_SLIPPAGE',
    message: 'sdk text',
    metadata: { slippage: '10' },
  },
  EXCESSIVE_OUTPUT_AMOUNT_CHANGE: {
    type: 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
    message: 'sdk text',
    metadata: { usdValueChange: -120, percentageChange: -4 },
  },
} as {
  [Type in QuoteSdkWarning['type']]: Extract<QuoteSdkWarning, { type: Type }>;
};
