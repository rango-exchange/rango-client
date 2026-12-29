import type { FetchStatus, FindToken } from '../store/slices/data';
import type { ConnectedWallet } from '../store/slices/wallets';
import type {
  QuoteSdkWarning,
  SelectedQuote,
  SwapButtonState,
  Wallet,
} from '../types';
import type { WalletType } from '@hub3js/core';
import type {
  AnySdkError,
  BlockReason,
  ExecutionFailure,
  HistoryItem,
  RouteEvent,
  StepEvent,
} from '@rango-dev/sdk';
import type { ExtendedWalletInfo } from '@rango-dev/wallets-react';
import type {
  BestRouteRequest,
  BlockchainMeta,
  SwapFee,
  SwapResult,
  Token,
} from 'rango-sdk';

import { i18n } from '@lingui/core';
import {
  HYPERLIQUID_SIGN_NETWORK,
  Networks,
} from '@rango-dev/internal-blockchains';
import BigNumber from 'bignumber.js';

import { SWAP_CANCEL_WARNING, swapButtonTitles } from '../constants/messages';
import { ZERO } from '../constants/numbers';
import {
  type FeesGroup,
  type NameOfFees,
  PERCENT_MULTIPLIER,
} from '../constants/quote';

import { tryRefineError, tryRefineErrorMessage } from './errors';
import {
  getCurrentStepIndex,
  getCurrentSwap,
  getStepWallet,
} from './historyItem';
import { getCurrentStepProgressOf, isSwapFailed } from './historyItemSteps';
import { isValidTokenAddress } from './meta';
import { getQuoteChains } from './wallets';

export function getSwapButtonState(params: {
  fetchMetaStatus: FetchStatus;
  anyWalletConnected: boolean;
  fetchingQuote: boolean;
  inputAmount: string;
  quote: SelectedQuote | null;
  warning: QuoteSdkWarning | null;
  error: AnySdkError | null;
  needsToWarnEthOnPath: boolean;
}): SwapButtonState {
  const {
    fetchMetaStatus,
    anyWalletConnected,
    fetchingQuote,
    inputAmount,
    quote,
    warning,
    error,
    needsToWarnEthOnPath,
  } = params;
  if (fetchMetaStatus !== 'success') {
    return {
      title: swapButtonTitles().connectWallet,
      action: 'connect-wallet',
      disabled: true,
    };
  }
  if (!anyWalletConnected) {
    return {
      title: swapButtonTitles().connectWallet,
      action: 'connect-wallet',
      disabled: false,
    };
  }
  if (fetchingQuote || !quote || error || !inputAmount || inputAmount === '0') {
    return {
      title: swapButtonTitles().swap,
      action: 'confirm-swap',
      disabled: true,
    };
  } else if (warning) {
    return {
      title: swapButtonTitles().swapAnyway,
      action: 'confirm-warning',
      disabled: false,
    };
  } else if (needsToWarnEthOnPath) {
    return {
      title: swapButtonTitles().ethWarning,
      action: 'confirm-warning',
      disabled: false,
    };
  }
  return {
    title: swapButtonTitles().swap,
    action: 'confirm-swap',
    disabled: false,
  };
}

export function canComputePriceImpact(
  quote: SelectedQuote | null,
  inputAmount: string,
  usdValue: BigNumber | null
) {
  const inputAmountNumber = parseFloat(inputAmount || '0');

  return !(
    quote &&
    (!usdValue || usdValue.lte(ZERO)) &&
    inputAmount &&
    inputAmount !== '0' &&
    inputAmountNumber !== 0
  );
}

export function getUsdFeeOfStep(
  step: SwapResult,
  findToken: FindToken
): BigNumber {
  let totalFeeInUsd = ZERO;
  for (let i = 0; i < step.fee.length; i++) {
    const fee = step.fee[i];
    if (!fee || fee.expenseType === 'DECREASE_FROM_OUTPUT') {
      continue;
    }

    const unitPrice = findToken(fee.asset)?.usdPrice || null;
    totalFeeInUsd = totalFeeInUsd.plus(
      new BigNumber(fee.amount).multipliedBy(unitPrice || 0)
    );
  }

  return totalFeeInUsd;
}

export function getUsdFee(fee: SwapFee): BigNumber {
  let totalFeeInUsd = ZERO;
  const price = new BigNumber(fee.price || 0);
  totalFeeInUsd = totalFeeInUsd.plus(
    new BigNumber(fee.amount).multipliedBy(price)
  );

  return totalFeeInUsd;
}

export function getTotalFeesInUsd(fees: SwapFee[]): BigNumber {
  return fees.reduce(
    (totalFee: BigNumber, fee) => totalFee.plus(getUsdFee(fee)),
    ZERO
  );
}
export function getFeesGroup(swaps: SwapResult[]): FeesGroup {
  return swaps.reduce(
    (result, swap) => {
      for (const fee of swap.fee) {
        const name = fee.name as NameOfFees;
        const feeGroup =
          fee.expenseType !== 'DECREASE_FROM_OUTPUT'
            ? result.payable
            : result.nonePayable;

        feeGroup[name] = [...(feeGroup[name] || []), fee];
      }
      return result;
    },
    { payable: {}, nonePayable: {} } as FeesGroup
  );
}

export function createQuoteRequestBody(params: {
  fromToken: Token;
  toToken: Token;
  inputAmount: string;
  wallets?: ConnectedWallet[];
  selectedWallets?: Wallet[];
  liquiditySources?: string[];
  excludeLiquiditySources?: boolean;
  disabledLiquiditySources: string[];
  slippage: number;
  affiliateRef: string | null;
  affiliatePercent: number | null;
  affiliateWallets: { [key: string]: string } | null;
  destination?: string;
  contractCall: boolean;
}): BestRouteRequest {
  const {
    fromToken,
    toToken,
    inputAmount,
    wallets,
    selectedWallets,
    disabledLiquiditySources,
    liquiditySources,
    excludeLiquiditySources,
    slippage,
    affiliateRef,
    affiliatePercent,
    affiliateWallets,
    destination,
    contractCall,
  } = params;
  const selectedWalletsMap = selectedWallets?.reduce(
    (
      selectedWalletsMap: BestRouteRequest['selectedWallets'],
      selectedWallet
    ) => (
      (selectedWalletsMap[selectedWallet.chain] = selectedWallet.address),
      selectedWalletsMap
    ),
    {}
  );

  const connectedWallets: BestRouteRequest['connectedWallets'] = [];

  wallets?.forEach((wallet) => {
    connectedWallets.push({
      blockchain: wallet.chain,
      addresses: [wallet.address],
    });
  });

  const requestBody: BestRouteRequest = {
    amount: inputAmount.toString(),
    affiliateRef: affiliateRef ?? undefined,
    affiliatePercent: affiliatePercent ?? undefined,
    affiliateWallets: affiliateWallets ?? undefined,
    from: {
      address: fromToken.address,
      blockchain: fromToken.blockchain,
      symbol: fromToken.symbol,
    },
    to: {
      address: toToken.address,
      blockchain: toToken.blockchain,
      symbol: toToken.symbol,
    },
    connectedWallets,
    selectedWallets: selectedWalletsMap ?? {},
    slippage: slippage.toString(),
    contractCall,
    ...(destination && { destination: destination }),
    ...(excludeLiquiditySources && {
      swapperGroups: disabledLiquiditySources.concat(liquiditySources ?? []),
      swappersGroupsExclude: true,
    }),
    ...(!excludeLiquiditySources && {
      swapperGroups: liquiditySources?.filter(
        (liquiditySource) => !disabledLiquiditySources.includes(liquiditySource)
      ),
      swappersGroupsExclude: false,
    }),
  };
  return requestBody;
}

export function getUsdInputFrom(quote: SelectedQuote): BigNumber | undefined {
  const inputAmount = quote.requestAmount;
  const inputTokenUsdPrice = quote.swaps[0]?.from.usdPrice;
  if (!inputAmount || !inputTokenUsdPrice) {
    return;
  }
  return new BigNumber(inputAmount).multipliedBy(inputTokenUsdPrice);
}

export function getUsdOutputFrom(quote: SelectedQuote): BigNumber | undefined {
  const outputAmount = quote?.outputAmount || null;
  const outputTokenUsdPrice = quote.swaps[quote.swaps.length - 1]?.to.usdPrice;
  if (!outputAmount || !outputTokenUsdPrice) {
    return;
  }
  return new BigNumber(outputAmount).multipliedBy(outputTokenUsdPrice);
}

export function getPercentageChange(input: string, output: string) {
  return new BigNumber(output)
    .div(new BigNumber(input))
    .minus(1)
    .multipliedBy(PERCENT_MULTIPLIER)
    .toNumber();
}

export type SwapMessages = {
  shortMessage: string;
  detailedMessage: { content: string; long: boolean };
};

function getProgressMessageOf(item: HistoryItem): string {
  const symbol =
    item._storage.data.result?.swaps[getCurrentStepIndex(item)]?.from.symbol ??
    '';
  switch (getCurrentStepProgressOf(item)) {
    case 'approval_signing':
      return `Confirm approval of ${symbol} in your wallet`;
    case 'approval_waiting':
      return `Waiting for approval of ${symbol} coin`;
    case 'tx_signing':
      return 'Executing transaction ...';
    case null:
      return '';
  }
}

export function getFailureMessage({
  message,
  detail,
}: ExecutionFailure): string {
  const text = message === 'Unexpected error' && detail ? detail : message;
  return tryRefineErrorMessage(text, text);
}

export function getSigningNetwork(blockchain: string): string {
  return blockchain === Networks.HYPERLIQUID
    ? HYPERLIQUID_SIGN_NETWORK
    : blockchain;
}

export function getRequiredNetworkOf(item: HistoryItem): string {
  return getSigningNetwork(
    item._queue.blocked?.metadata.blockchain ??
      getCurrentSwap(item)?.from.blockchain ??
      ''
  );
}

export function getChangeNetworkMessage(item: HistoryItem): string {
  return i18n.t('Change {wallet} wallet network to {network}', {
    wallet: getStepWallet(item)?.walletId ?? '',
    network: getRequiredNetworkOf(item),
  });
}

export function getSwapMessagesOf(
  item: HistoryItem,
  getWalletInfo?: (type: WalletType) => ExtendedWalletInfo | undefined,
  switchError?: string
): SwapMessages {
  const { failure } = item._storage;
  const blockReason = item._queue.blocked?.reason;
  if (!failure && blockReason) {
    return {
      shortMessage: getBlockedMessage(
        item,
        blockReason,
        getWalletInfo,
        switchError
      ),
      detailedMessage: { content: '', long: false },
    };
  }
  if (!failure) {
    return {
      shortMessage: getProgressMessageOf(item),
      detailedMessage: { content: '', long: false },
    };
  }

  const { message, detail } = failure;
  let shortMessage = getFailureMessage(failure);
  let detailedMessage =
    message === 'Unexpected error' || detail === message ? '' : detail ?? '';
  const refined = tryRefineError(message) ?? tryRefineError(detailedMessage);
  if (refined) {
    detailedMessage = [message, detailedMessage].filter(Boolean).join('\n');
    shortMessage = refined.message;
  }
  if (failure.reasonCode === 'USER_CANCEL') {
    detailedMessage = SWAP_CANCEL_WARNING;
  }
  const isRpc =
    message.indexOf('code') !== -1 && message.indexOf('reason') !== -1;

  return {
    shortMessage,
    detailedMessage: { content: detailedMessage, long: isRpc },
  };
}

function getBlockedMessage(
  item: HistoryItem,
  blockReason: BlockReason['reason'],
  getWalletInfo?: (type: WalletType) => ExtendedWalletInfo | undefined,
  switchError?: string
): string {
  switch (blockReason) {
    case 'NOT_CONNECTED':
    case 'ACCOUNT_MISMATCH': {
      const walletId = getStepWallet(item)?.walletId;
      const walletName = walletId
        ? getWalletInfo?.(walletId)?.name ?? walletId
        : '';
      return walletName
        ? i18n.t('Connect {wallet}', { wallet: walletName })
        : i18n.t('Connect');
    }
    case 'NETWORK_MISMATCH':
      return switchError || getChangeNetworkMessage(item);
  }
}

export function shouldRetrySwapOf(item: HistoryItem): boolean {
  return isSwapFailed(item);
}

export function isConfirmSwapDisabled(
  fetching: boolean,
  isCustomDestinationOpen: boolean,
  customDestination: string | null,
  quote: SelectedQuote | null,
  selectedWallets: { walletType: string; chain: string }[],
  lastStepToBlockchain: BlockchainMeta | undefined
): boolean {
  if (!quote || fetching) {
    return true;
  }

  const allChains = getQuoteChains({ filter: 'all', quote });

  const requiredChains = getQuoteChains({ filter: 'required', quote });

  const everyWalletSelected = allChains.every((chain) =>
    selectedWallets.some((selectedWallet) => selectedWallet.chain === chain)
  );

  const everyRequiredWalletSelected = requiredChains.every((chain) =>
    selectedWallets.some((selectedWallet) => selectedWallet.chain === chain)
  );

  const customDestinationIsValid =
    customDestination && lastStepToBlockchain
      ? isValidTokenAddress(lastStepToBlockchain, customDestination)
      : false;

  return (
    (!isCustomDestinationOpen && !everyWalletSelected) ||
    (isCustomDestinationOpen && !customDestination) ||
    (isCustomDestinationOpen &&
      !!customDestination &&
      (!customDestinationIsValid || !everyRequiredWalletSelected))
  );
}

export function isTokensIdentical(tokenA: Token, tokenB: Token) {
  return (
    tokenA.blockchain === tokenB.blockchain &&
    tokenA.symbol === tokenB.symbol &&
    tokenA.address === tokenB.address
  );
}

export function isSwapFinished(event: RouteEvent | StepEvent) {
  return event.type === 'failed' || event.type === 'succeeded';
}
