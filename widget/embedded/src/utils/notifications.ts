import type { RouteEventData, StepEventData } from '../types';
import type { NotificationMessage } from '../types/notification';
import type { ExecutionFailure, ExecutionTransaction } from '@rango-dev/sdk';

import { APPROVE_PREREQUISITE_TYPES } from './historyItemSteps';
import { getFailureMessage, getSigningNetwork } from './swap';

function getFailedMessage(
  failure: ExecutionFailure | null
): NotificationMessage {
  return {
    message: `Swap failed: ${
      failure ? getFailureMessage(failure) : 'Reason is unknown'
    }`,
    messageSeverity: 'error',
  };
}

function getNetworkChangeMessage(
  data: StepEventData,
  transaction: ExecutionTransaction | undefined
): NotificationMessage {
  const { step, view } = data;
  const blockchain =
    transaction?.data.value.blockChain ??
    view._queue.blocked?.metadata.blockchain ??
    view._storage.data.result.swaps[step - 1]?.from.blockchain ??
    '';
  return {
    message: `Please change your wallet network to ${getSigningNetwork(
      blockchain
    )}.`,
    messageSeverity: 'warning',
  };
}

export function getRouteEventMessage(
  data: RouteEventData
): NotificationMessage {
  const { event, view } = data;
  const { data: route, transactions, failure } = view._storage;
  const { swaps } = route.result;
  const lastSwap = swaps[swaps.length - 1];

  switch (event.type) {
    case 'started':
      return {
        message: 'Swap process started',
        messageSeverity: 'success',
      };
    case 'succeeded': {
      const outputAmount =
        transactions[`s${swaps.length}`]?.execution.result.checkResult
          ?.outputAmount ?? '';
      const toAsset = lastSwap
        ? `${lastSwap.to.blockchain}.${lastSwap.to.symbol}`
        : '';
      return {
        message: `You received ${outputAmount} ${toAsset}, hooray!`,
        messageSeverity: 'success',
      };
    }
    case 'failed':
      return getFailedMessage(failure);
  }
}

export function getStepEventMessage(
  data: StepEventData
): NotificationMessage | null {
  const { event, step, transactionId, view } = data;
  const { data: route, transactions, failure } = view._storage;
  const swap = route.result.swaps[step - 1];
  const fromAsset = swap ? `${swap.from.blockchain}.${swap.from.symbol}` : '';
  const toAsset = swap ? `${swap.to.blockchain}.${swap.to.symbol}` : '';
  const transaction = transactionId ? transactions[transactionId] : undefined;
  const isPrerequisite = transaction?.data.type === 'prerequisite';
  const isApproval =
    isPrerequisite &&
    APPROVE_PREREQUISITE_TYPES.includes(transaction.data.value.type);
  const isTrustline = isPrerequisite && !isApproval;

  switch (event.type) {
    case 'started':
      return {
        message: 'Swap process started',
        messageSeverity: 'success',
      };
    case 'succeeded': {
      const outputAmount =
        transactions[`s${step}`]?.execution.result.checkResult?.outputAmount ??
        '';
      return {
        message: `You received ${outputAmount} ${toAsset}, hooray!`,
        messageSeverity: 'success',
      };
    }
    case 'failed':
      return getFailedMessage(failure);
    case 'tx_execution':
      if (isTrustline) {
        return null;
      }
      if (event.status === 'create_tx') {
        return {
          message: 'Please wait while the transaction is created ...',
          messageSeverity: 'info',
        };
      }
      if (event.status === 'switch_network') {
        return getNetworkChangeMessage(data, transaction);
      }
      if (event.status === 'send_tx') {
        return {
          message: isApproval
            ? `Please confirm '${swap?.swapperId}' smart contract access to ${fromAsset}`
            : 'Please confirm transaction request in your wallet',
          messageSeverity: 'warning',
        };
      }
      return {
        message: isApproval
          ? 'Approve transaction sent successfully'
          : 'Transaction sent successfully',
        messageSeverity: 'info',
      };
    case 'check_status':
      if (isTrustline) {
        return null;
      }
      return {
        message: isApproval
          ? 'Checking approve transaction status ...'
          : 'Checking transaction status ...',
        messageSeverity: 'info',
      };
    case 'approval_tx_succeeded':
      return {
        message: 'Smart contract called successfully',
        messageSeverity: 'success',
      };
    case 'output_revealed':
      return {
        message: 'Transaction output amount revealed',
        messageSeverity: 'success',
      };
    case 'tx_execution_blocked':
      if (event.status === 'waiting_for_wallet_connect') {
        return {
          message: 'Please connect your wallet.',
          messageSeverity: 'warning',
        };
      }
      if (event.status === 'waiting_for_change_wallet_account') {
        return {
          message: 'Please change your wallet account.',
          messageSeverity: 'warning',
        };
      }
      return getNetworkChangeMessage(data, transaction);
  }
}
