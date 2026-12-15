import type { GetStep } from '../SwapDetailsAlerts';
import type { HistoryItem } from '@rango-dev/sdk';
import type { Step, StepDetailsProps } from '@rango-dev/ui';

import React from 'react';

import {
  TOKEN_AMOUNT_MAX_DECIMALS,
  TOKEN_AMOUNT_MIN_DECIMALS,
} from '../../constants/routing';
import { getSwapsOf } from '../../utils/historyItem';
import {
  getStepOutputOrExpectedAmountOf,
  getStepStatusOf,
} from '../../utils/historyItemSteps';
import {
  getBlockchainShortNameFor,
  getSwapperDisplayName,
} from '../../utils/meta';
import { numberToString } from '../../utils/numbers';
import { SwapDetailsAlerts } from '../SwapDetailsAlerts';

export const RESET_INTERVAL = 2_000;
export const SECONDS = 60;

export const getSteps = ({
  item,
  blockchains,
  swappers,
  ...args
}: GetStep): Step[] => {
  const swaps = getSwapsOf(item);
  return swaps.map((swap, index) => {
    const amountToConvert =
      index === 0
        ? item._storage.data.requestAmount
        : getStepOutputOrExpectedAmountOf(item, index - 1);
    const outputAmount = getStepOutputOrExpectedAmountOf(item, index);
    return {
      from: {
        token: { displayName: swap.from.symbol, image: swap.from.logo ?? '' },
        chain: {
          displayName:
            getBlockchainShortNameFor(swap.from.blockchain, blockchains) ?? '',
          image: swap.from.blockchainLogo ?? '',
        },
        price: {
          value: numberToString(
            amountToConvert,
            TOKEN_AMOUNT_MIN_DECIMALS,
            TOKEN_AMOUNT_MAX_DECIMALS
          ),
          realValue: amountToConvert ?? '',
        },
      },
      to: {
        token: { displayName: swap.to.symbol, image: swap.to.logo },
        chain: {
          displayName:
            getBlockchainShortNameFor(swap.to.blockchain, blockchains) ?? '',
          image: swap.to.blockchainLogo ?? '',
        },
        price: {
          value: numberToString(
            outputAmount,
            TOKEN_AMOUNT_MIN_DECIMALS,
            TOKEN_AMOUNT_MAX_DECIMALS
          ),
          realValue: outputAmount ?? '',
        },
      },
      swapper: {
        displayName: getSwapperDisplayName(swap.swapperId, swappers) ?? '',
        image: swap.swapperLogo ?? '',
        type: swap.swapperType,
      },
      internalSwaps: swap.internalSwaps
        ? swap.internalSwaps.map((internalSwap) => {
            return {
              from: {
                chain: {
                  displayName:
                    getBlockchainShortNameFor(
                      internalSwap.from.blockchain,
                      blockchains
                    ) ?? '',
                  image: internalSwap.from.blockchainLogo ?? '',
                },
              },
              to: {
                chain: {
                  displayName:
                    getBlockchainShortNameFor(
                      internalSwap.to.blockchain,
                      blockchains
                    ) ?? '',
                  image: internalSwap.to.blockchainLogo ?? '',
                },
              },
              swapper: {
                displayName:
                  getSwapperDisplayName(internalSwap.swapperId, swappers) ?? '',
                image: internalSwap.swapperLogo ?? '',
                type: internalSwap.swapperType,
              },
            };
          })
        : [],
      alerts: <SwapDetailsAlerts item={item} index={index} {...args} />,
    };
  });
};

export function getStepState(
  item: HistoryItem,
  index: number
): StepDetailsProps['state'] {
  switch (getStepStatusOf(item, index)) {
    case 'not_started':
      return 'default';
    case 'running':
      return 'in-progress';
    case 'blocked':
      return 'warning';
    case 'failed':
      return 'error';
    case 'success':
      return 'completed';
  }
}
