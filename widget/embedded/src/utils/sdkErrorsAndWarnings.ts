import type { QuoteSdkWarning, QuoteSdkWarningType, Wallet } from '../types';
import type {
  AnySdkError,
  BridgeLimitMetadata,
  ExcessiveOutputAmountChangeWarningMetadata,
  InsufficientBalanceWarningMetadata,
  InsufficientSlippageWarningMetadata,
  QuoteEntry,
  SdkWarning,
} from '@rango-dev/sdk';
import type { BlockchainMeta } from 'rango-sdk';

import { i18n } from '@lingui/core';
import { SdkError } from '@rango-dev/sdk';
import BigNumber from 'bignumber.js';

import { errorMessages } from '../constants/errors';
import {
  BALANCE_MAX_DECIMALS,
  BALANCE_MIN_DECIMALS,
  TOKEN_AMOUNT_MAX_DECIMALS,
  TOKEN_AMOUNT_MIN_DECIMALS,
} from '../constants/routing';

import { getBlockchainShortNameFor } from './meta';
import { numberToString } from './numbers';

type Unknown = Record<string, unknown>;

const isObject = (value: unknown): value is Unknown =>
  typeof value === 'object' && value !== null;

function bridgeLimitRangeText(
  limit: BridgeLimitMetadata['limit'],
  exclusive: boolean,
  amount: string,
  symbol: string
): string {
  if (limit === 'MIN') {
    return exclusive
      ? i18n.t({
          id: 'Required: > {min} {symbol}',
          values: { min: amount, symbol },
        })
      : i18n.t({
          id: 'Required: >= {min} {symbol}',
          values: { min: amount, symbol },
        });
  }
  return exclusive
    ? i18n.t({
        id: 'Required: < {max} {symbol}',
        values: { max: amount, symbol },
      })
    : i18n.t({
        id: 'Required: <= {max} {symbol}',
        values: { max: amount, symbol },
      });
}

export function getBridgeLimitMessages({
  swap,
  limit,
  limitValue,
  exclusive,
}: BridgeLimitMetadata): {
  fromAmountRangeError: string;
  recommendation: string;
} {
  const amount = numberToString(
    limitValue,
    TOKEN_AMOUNT_MIN_DECIMALS,
    TOKEN_AMOUNT_MAX_DECIMALS
  );
  const { increaseAmount, decreaseAmount } = errorMessages().bridgeLimitErrors;
  return {
    fromAmountRangeError: bridgeLimitRangeText(
      limit,
      exclusive,
      amount,
      swap.from.symbol
    ),
    recommendation: limit === 'MIN' ? increaseAmount : decreaseAmount,
  };
}

// An SdkError is the only value quotes and confirm are expected to reject with; anything else is a bug and is rethrown.
export function toSdkError(e: unknown): AnySdkError {
  if (e instanceof SdkError) {
    return e;
  }
  throw new Error('Expected an SdkError from the SDK', { cause: e });
}

function unexpectedSdkError(error: AnySdkError): Error {
  return new Error(`quotes and confirm never reject with ${error.type}`, {
    cause: error,
  });
}

export function isRequestFailedError(error: AnySdkError): boolean {
  switch (error.type) {
    case 'REQUEST_FAILED':
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
    case 'SERVER_ERROR':
      return true;
    case 'NO_RESULT':
    case 'BRIDGE_LIMIT':
    case 'UNKNOWN_SLIPPAGE':
    case 'INVALID_INPUT':
    case 'REQUEST_CANCELED':
      return false;
    case 'CLIENT_PAUSED':
      throw unexpectedSdkError(error);
    default:
      throw new Error(
        `Unexpected SDK error type ${String((error as { type: unknown }).type)}`
      );
  }
}

type ClientHttpError = Extract<
  AnySdkError,
  {
    type:
      | 'BAD_REQUEST'
      | 'UNAUTHORIZED'
      | 'FORBIDDEN'
      | 'NOT_FOUND'
      | 'TOO_MANY_REQUESTS';
  }
>;

export function isClientHttpError(
  error: AnySdkError
): error is ClientHttpError {
  switch (error.type) {
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
      return true;
    case 'REQUEST_FAILED':
    case 'SERVER_ERROR':
    case 'NO_RESULT':
    case 'BRIDGE_LIMIT':
    case 'UNKNOWN_SLIPPAGE':
    case 'INVALID_INPUT':
    case 'REQUEST_CANCELED':
    case 'CLIENT_PAUSED':
      return false;
  }
}

export function getQuoteErrorMessage(error: AnySdkError): string {
  switch (error.type) {
    case 'NO_RESULT':
      return (
        error.metadata?.diagnosisMessage ?? errorMessages().noResultError.title
      );
    case 'REQUEST_FAILED':
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
      return error.message;
    case 'SERVER_ERROR':
      return errorMessages().genericServerError;
    case 'INVALID_INPUT':
      return errorMessages().invalidInputError;
    case 'UNKNOWN_SLIPPAGE':
      return errorMessages().unknownSlippageError;
    case 'BRIDGE_LIMIT':
    case 'REQUEST_CANCELED':
      return '';
    case 'CLIENT_PAUSED':
      throw unexpectedSdkError(error);
    default:
      throw new Error(
        `Unexpected SDK error type ${String((error as { type: unknown }).type)}`
      );
  }
}

export type QuoteErrorLogTags = {
  [field: string]: unknown;
  type:
    | 'NO_RESULT'
    | 'REQUEST_FAILED'
    | 'REQUEST_CANCELED'
    | 'BRIDGE_LIMIT'
    | 'UNKNOWN_SLIPPAGE'
    | 'INVALID_INPUT';
};

export function quoteErrorLogTags(error: AnySdkError): QuoteErrorLogTags {
  switch (error.type) {
    case 'REQUEST_FAILED':
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
    case 'SERVER_ERROR':
      return {
        type: 'REQUEST_FAILED',
        sdkType: error.type,
        message: error.message,
        httpStatus: httpStatus(error),
      };
    case 'INVALID_INPUT':
      return { type: 'INVALID_INPUT' };
    case 'NO_RESULT':
      return {
        type: 'NO_RESULT',
        diagnosisMessage: error.metadata?.diagnosisMessage,
      };
    case 'BRIDGE_LIMIT': {
      const { fromAmountRangeError, recommendation } = getBridgeLimitMessages(
        error.metadata
      );
      return {
        type: 'BRIDGE_LIMIT',
        swap: error.metadata.swap,
        fromAmountRangeError,
        recommendation,
      };
    }
    case 'UNKNOWN_SLIPPAGE':
      return {
        type: 'UNKNOWN_SLIPPAGE',
        swapIndex: error.metadata.swapIndex,
      };
    case 'REQUEST_CANCELED':
      return { type: 'REQUEST_CANCELED' };
    case 'CLIENT_PAUSED':
      throw unexpectedSdkError(error);
    default:
      throw new Error(
        `Unexpected SDK error type ${String((error as { type: unknown }).type)}`
      );
  }
}

const WARNING_PRIORITY = [
  'HIGH_VALUE_LOSS',
  'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
  'UNKNOWN_PRICE',
  'INSUFFICIENT_SLIPPAGE',
  'HIGH_SLIPPAGE',
] as const satisfies readonly QuoteSdkWarningType[];

const USD_CHANGE_DECIMALS = 2;

export function formatOutputAmountChange({
  usdValueChange,
  percentageChange,
}: ExcessiveOutputAmountChangeWarningMetadata): {
  usdValueChange: string;
  percentageChange: string;
} {
  return {
    usdValueChange: numberToString(usdValueChange, null, USD_CHANGE_DECIMALS),
    percentageChange: numberToString(
      percentageChange,
      null,
      USD_CHANGE_DECIMALS
    ),
  };
}

export function getRecommendedSlippagesByIndex({
  recommendedSlippages,
}: InsufficientSlippageWarningMetadata): Record<number, string> {
  return Object.fromEntries(
    recommendedSlippages.map(({ swapIndex, slippage }) => [swapIndex, slippage])
  );
}

export function pickQuoteWarning(
  warnings: readonly SdkWarning[]
): QuoteSdkWarning | null {
  for (const type of WARNING_PRIORITY) {
    const found = warnings.find(
      (warning): warning is QuoteSdkWarning => warning.type === type
    );
    if (found) {
      return found;
    }
  }
  return null;
}

function formatBalance({
  amount,
  decimals,
}: InsufficientBalanceWarningMetadata['current']): string {
  return numberToString(
    new BigNumber(amount).shiftedBy(-decimals),
    BALANCE_MIN_DECIMALS,
    BALANCE_MAX_DECIMALS
  );
}

function toBalanceMessage(
  metadata: InsufficientBalanceWarningMetadata,
  blockchains: BlockchainMeta[]
): string {
  const { asset, required, current, reason: shortFor } = metadata;
  const symbol = asset.symbol;
  const currentAmount = formatBalance(current);
  const requiredAmount = formatBalance(required);
  let reason = '';
  if (shortFor === 'FEE') {
    reason = i18n.t(' for network fee');
  }
  if (shortFor === 'INPUT_ASSET') {
    reason = i18n.t(' for swap');
  }
  if (shortFor === 'FEE_AND_INPUT_ASSET') {
    reason = i18n.t(' for input and network fee');
  }
  return i18n.t({
    id: `Needs ≈ {requiredAmount} {symbol}{reason}, but you have {currentAmount} {symbol} in your {blockchain} wallet.`,
    values: {
      requiredAmount,
      symbol,
      reason,
      currentAmount,
      blockchain: getBlockchainShortNameFor(asset.blockchain, blockchains),
    },
  });
}

export function toBalanceMessages(
  warnings: readonly SdkWarning[],
  wallets: Wallet[],
  blockchains: BlockchainMeta[]
): string[] {
  const shortages = warnings.flatMap((warning) =>
    warning.type === 'INSUFFICIENT_BALANCE' ? [warning.metadata] : []
  );
  return wallets.flatMap((wallet) =>
    shortages
      .filter(
        (shortage) =>
          shortage.blockchain === wallet.chain &&
          shortage.address.toLowerCase() === wallet.address.toLowerCase()
      )
      .map((shortage) => toBalanceMessage(shortage, blockchains))
  );
}

export function isRetryableError(e: unknown): boolean {
  if (!(e instanceof SdkError)) {
    return true;
  }
  const { type } = e;
  switch (type) {
    case 'REQUEST_FAILED':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
    case 'SERVER_ERROR':
      return true;
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'REQUEST_CANCELED':
    case 'NO_RESULT':
    case 'BRIDGE_LIMIT':
    case 'UNKNOWN_SLIPPAGE':
    case 'INVALID_INPUT':
      return false;
    case 'CLIENT_PAUSED':
      throw unexpectedSdkError(e);
    default:
      throw new Error(`Unexpected SDK error type ${String(type)}`);
  }
}

export function httpStatus(e: unknown): number | undefined {
  if (
    !(e instanceof SdkError) ||
    !isObject(e.cause) ||
    e.cause.isAxiosError !== true
  ) {
    return undefined;
  }
  const { response } = e.cause;
  return isObject(response) && typeof response.status === 'number'
    ? response.status
    : undefined;
}

export function getQuoteErrorAndWarning(entry: QuoteEntry | undefined): {
  error: AnySdkError | null;
  warning: QuoteSdkWarning | null;
} {
  if (!entry) {
    return { error: null, warning: null };
  }
  const { error, warnings } = entry.metadata;
  return {
    error: error && error.type !== 'NO_RESULT' ? error : null,
    warning: pickQuoteWarning(warnings),
  };
}
