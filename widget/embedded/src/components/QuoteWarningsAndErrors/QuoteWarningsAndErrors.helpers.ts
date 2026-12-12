import type { QuoteSdkWarning } from '../../types';
import type { AnySdkError } from '@rango-dev/sdk';

import { i18n } from '@lingui/core';

import { errorMessages } from '../../constants/errors';
import { getPriceImpactLevel } from '../../utils/quote';
import {
  formatOutputAmountChange,
  getBridgeLimitMessages,
} from '../../utils/sdkErrorsAndWarnings';

export type ActionType =
  | 'show-info'
  | 'change-settings'
  | 'change-slippage'
  | null;

export type AlertInfo = {
  alertType: 'error' | 'warning';
  title: string;
  action: ActionType;
  actionButtonTitle: string | null;
};

export function makeAlerts(
  warning: QuoteSdkWarning | null,
  error: AnySdkError | null
): AlertInfo | null {
  const alertInfo: AlertInfo = {
    alertType: 'warning',
    title: '',
    action: null,
    actionButtonTitle: null,
  };

  if (error?.type === 'BRIDGE_LIMIT') {
    alertInfo.alertType = 'error';
    alertInfo.title = getBridgeLimitMessages(error.metadata).recommendation;
    return alertInfo;
  }
  if (error?.type === 'UNKNOWN_SLIPPAGE') {
    alertInfo.alertType = 'error';
    alertInfo.title = errorMessages().unknownSlippageError;
    return alertInfo;
  }
  if (warning) {
    switch (warning.type) {
      case 'HIGH_VALUE_LOSS': {
        const warningLevel = getPriceImpactLevel(warning.metadata.priceImpact);
        if (warningLevel === 'high') {
          alertInfo.alertType = 'error';
        }
        alertInfo.action = 'show-info';
        alertInfo.title = errorMessages().highValueLossError.title;
        break;
      }
      case 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE': {
        alertInfo.title = i18n.t({
          id: 'Output amount changed by {percentageChange}% (${usdValueChange}).',
          values: formatOutputAmountChange(warning.metadata),
        });
        break;
      }
      case 'UNKNOWN_PRICE': {
        alertInfo.title = errorMessages().unknownPriceError.title;
        break;
      }
      case 'INSUFFICIENT_SLIPPAGE': {
        alertInfo.title = i18n.t({
          id: 'We recommend you to increase slippage to at least {minRequiredSlippage} for this route.',
          values: {
            minRequiredSlippage: warning.metadata.minRequiredSlippage,
          },
        });
        alertInfo.action = 'change-slippage';
        alertInfo.actionButtonTitle = i18n.t('Increase');

        break;
      }
      case 'HIGH_SLIPPAGE': {
        alertInfo.title = i18n.t('Caution, your slippage is high.');
        alertInfo.action = 'change-settings';
        break;
      }

      default:
        throw new Error(
          `Unexpected warning type ${String(
            (warning as { type: unknown }).type
          )}`
        );
    }

    return alertInfo;
  }
  return null;
}

export function getRequiredSlippage(
  warning: QuoteSdkWarning | null
): number | null {
  if (warning?.type === 'INSUFFICIENT_SLIPPAGE') {
    return Number(warning.metadata.minRequiredSlippage);
  }
  return null;
}
