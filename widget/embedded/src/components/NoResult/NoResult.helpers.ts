import type { Info } from './NoResult.types';
import type { AnySdkError } from '@rango-dev/sdk';

import { i18n } from '@lingui/core';

import { errorMessages } from '../../constants/errors';
import {
  isClientHttpError,
  isRequestFailedError,
} from '../../utils/sdkErrorsAndWarnings';

const SMALL_NO_ROUTE__ICON_SIZE = 24;
const LARGE_NO_ROUTE_ICON_SIZE = 60;

export function makeInfo(
  error: AnySdkError | null,
  disabledLiquiditySources: string[],
  toggleAllLiquiditySources: (shouldReset: boolean) => void,
  refetchQuote: () => void
): Info {
  if (error && isRequestFailedError(error) && !isClientHttpError(error)) {
    return {
      alert: {
        type: 'warning',
        text: errorMessages().genericServerError,
        action: {
          onClick: refetchQuote,
          title: i18n.t('Retry'),
        },
      },
      description: '',
    };
  } else if (disabledLiquiditySources.length) {
    return {
      alert: {
        type: 'warning',
        text: errorMessages().liquiditySourcesError.title,
        action: {
          onClick: () => toggleAllLiquiditySources(true),
          title: i18n.t('Reset'),
        },
      },
      description: errorMessages().liquiditySourcesError.description,
    };
  } else if (error && isClientHttpError(error)) {
    return {
      alert: {
        type: 'error',
        text: error.message,
        action: null,
      },
      description: '',
    };
  } else if (error?.type === 'NO_RESULT' && error.metadata?.diagnosisMessage) {
    return {
      alert: {
        type: 'error',
        text: error.metadata.diagnosisMessage,
        action: null,
      },
      description: '',
    };
  }
  return {
    alert: null,
    description: errorMessages().noResultError.description,
  };
}

export enum NoRouteIconSize {
  small = SMALL_NO_ROUTE__ICON_SIZE,
  large = LARGE_NO_ROUTE_ICON_SIZE,
}

export enum NoRouteTitleSize {
  small = 'small',
  large = 'medium',
}
