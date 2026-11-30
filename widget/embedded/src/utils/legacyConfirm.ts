// TEMPORARY: adapts the legacy confirm flow's errors and warnings to the SDK's types.
import type {
  BridgeLimitError,
  QuoteError,
  QuoteSdkWarning,
  QuoteWarning,
} from '../types';
import type { AnySdkError, BridgeLimitMetadata } from '@rango-dev/sdk';

import { SdkError } from '@rango-dev/sdk';
import BigNumber from 'bignumber.js';

import { QuoteErrorType, QuoteWarningType } from '../types';

function toBridgeLimitMetadata({
  swap,
}: BridgeLimitError): BridgeLimitMetadata {
  const { fromAmount, fromAmountMinValue, fromAmountMaxValue } = swap;
  const exclusive = swap.fromAmountRestrictionType === 'EXCLUSIVE';
  const maximum = fromAmountMaxValue ? new BigNumber(fromAmountMaxValue) : null;
  const breaksMaximum = exclusive
    ? maximum?.lte(fromAmount)
    : maximum?.lt(fromAmount);
  return breaksMaximum
    ? { swap, limit: 'MAX', limitValue: fromAmountMaxValue ?? '', exclusive }
    : { swap, limit: 'MIN', limitValue: fromAmountMinValue ?? '', exclusive };
}

export function toQuoteSdkError(error: QuoteError): AnySdkError {
  switch (error.type) {
    case QuoteErrorType.NO_RESULT:
      return new SdkError('NO_RESULT', '', {
        metadata: { diagnosisMessage: error.diagnosisMessage },
      });
    case QuoteErrorType.REQUEST_FAILED:
      return new SdkError('REQUEST_FAILED', '');
    case QuoteErrorType.BRIDGE_LIMIT:
      return new SdkError('BRIDGE_LIMIT', '', {
        metadata: toBridgeLimitMetadata(error),
      });
    case QuoteErrorType.INSUFFICIENT_SLIPPAGE:
      return new SdkError('UNKNOWN_SLIPPAGE', '', {
        metadata: {
          swapIndex: Number(
            Object.keys(error.recommendedSlippages ?? {})[0] ?? 0
          ),
        },
      });
    // `handleQuoteErrors` returns any error's cause, so the type can be unknown. It shows no message.
    case QuoteErrorType.REQUEST_CANCELED:
    default:
      return new SdkError('REQUEST_CANCELED', '');
  }
}

export function toQuoteSdkWarning(warning: QuoteWarning): QuoteSdkWarning {
  const message = '';
  switch (warning.type) {
    case QuoteWarningType.HIGH_VALUE_LOSS:
      return {
        type: 'HIGH_VALUE_LOSS',
        message,
        metadata: {
          inputUsdValue: warning.inputUsdValue.toNumber(),
          outputUsdValue: warning.outputUsdValue.toNumber(),
          priceImpact: warning.priceImpact,
          totalFee: warning.totalFee.toNumber(),
          warningLevel: warning.warningLevel,
        },
      };
    case QuoteWarningType.EXCESSIVE_OUTPUT_AMOUNT_CHANGE:
      return {
        type: 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
        message,
        metadata: {
          usdValueChange: warning.usdValueChange,
          // Null when the new output is worth $0. It's formatted as empty text.
          percentageChange: warning.percentageChange as number,
        },
      };
    case QuoteWarningType.UNKNOWN_PRICE:
      return { type: 'UNKNOWN_PRICE', message };
    case QuoteWarningType.INSUFFICIENT_SLIPPAGE:
      return {
        type: 'INSUFFICIENT_SLIPPAGE',
        message,
        metadata: {
          recommendedSlippages: Object.entries(
            warning.recommendedSlippages ?? {}
          ).map(([swapIndex, slippage]) => ({
            swapIndex: Number(swapIndex),
            slippage,
          })),
          minRequiredSlippage: warning.minRequiredSlippage ?? '',
        },
      };
    case QuoteWarningType.HIGH_SLIPPAGE:
      return {
        type: 'HIGH_SLIPPAGE',
        message,
        metadata: { slippage: warning.slippage ?? '' },
      };
  }
}
