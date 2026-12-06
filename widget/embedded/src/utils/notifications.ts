import type { RouteEventData, StepEventData } from '../types';
import type { NotificationMessage } from '../types/notification';
import type { ExecutionFailure } from '@rango-dev/sdk';

import { i18n } from '@lingui/core';

function getFailedMessage(
  failure: ExecutionFailure | null
): NotificationMessage {
  return {
    message: i18n.t({
      id: 'Swap failed: {reason}',
      values: {
        reason:
          failure?.detail ?? failure?.message ?? i18n.t('Reason is unknown'),
      },
    }),
    messageSeverity: 'error',
  };
}

/**
 * The notification text of a swap's end (the SDK's `routeEvent`): what the
 * swap's last step delivered when it succeeds, or why it failed.
 */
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
        message: i18n.t('Swap process started'),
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
        message: i18n.t({
          id: 'You received {outputAmount} {toAsset}, hooray!',
          values: { outputAmount, toAsset },
        }),
        messageSeverity: 'success',
      };
    }
    case 'failed':
      return getFailedMessage(failure);
  }
}

/** The notification text of an SDK step event, as the old swap engine worded it. */
export function getStepEventMessage(data: StepEventData): NotificationMessage {
  const { event, step, transactionId, view } = data;
  const { data: route, transactions, failure } = view._storage;
  const swap = route.result.swaps[step - 1];
  const fromAsset = swap ? `${swap.from.blockchain}.${swap.from.symbol}` : '';
  const toAsset = swap ? `${swap.to.blockchain}.${swap.to.symbol}` : '';
  const transaction = transactionId ? transactions[transactionId] : undefined;
  const isPrerequisite = transaction?.data.type === 'prerequisite';

  switch (event.type) {
    case 'started':
      return {
        message: i18n.t('Swap process started'),
        messageSeverity: 'success',
      };
    case 'succeeded': {
      const outputAmount =
        transactions[`s${step}`]?.execution.result.checkResult?.outputAmount ??
        '';
      return {
        message: i18n.t({
          id: 'You received {outputAmount} {toAsset}, hooray!',
          values: { outputAmount, toAsset },
        }),
        messageSeverity: 'success',
      };
    }
    case 'failed':
      return getFailedMessage(failure);
    case 'tx_execution':
      if (event.status === 'create_tx') {
        return {
          message: i18n.t('Please wait while the transaction is created ...'),
          messageSeverity: 'info',
        };
      }
      if (event.status === 'send_tx') {
        return {
          message: isPrerequisite
            ? i18n.t({
                id: 'Please confirm {swapper} smart contract access to {fromAsset}',
                values: { swapper: `'${swap?.swapperId ?? ''}'`, fromAsset },
              })
            : i18n.t('Please confirm transaction request in your wallet'),
          messageSeverity: 'warning',
        };
      }
      if (event.status === 'tx_sent') {
        return {
          message: isPrerequisite
            ? i18n.t('Approve transaction sent successfully')
            : i18n.t('Transaction sent successfully'),
          messageSeverity: 'info',
        };
      }
      return { message: '', messageSeverity: 'info' };
    case 'check_status':
      return {
        message: isPrerequisite
          ? i18n.t('Checking approve transaction status ...')
          : i18n.t('Checking transaction status ...'),
        messageSeverity: 'info',
      };
    case 'approval_tx_succeeded':
      return {
        message: i18n.t('Smart contract called successfully'),
        messageSeverity: 'success',
      };
    case 'output_revealed':
      return {
        message: i18n.t('Transaction output amount revealed'),
        messageSeverity: 'success',
      };
    case 'tx_execution_blocked':
      if (event.status === 'waiting_for_wallet_connect') {
        return {
          message: i18n.t('Please connect your wallet.'),
          messageSeverity: 'warning',
        };
      }
      if (event.status === 'waiting_for_change_wallet_account') {
        return {
          message: i18n.t('Please change your wallet account.'),
          messageSeverity: 'warning',
        };
      }
      return {
        message: i18n.t({
          id: 'Please change your wallet network to {network}.',
          values: {
            network:
              view._queue.blocked?.metadata.blockchain ??
              swap?.from.blockchain ??
              '',
          },
        }),
        messageSeverity: 'warning',
      };
  }
}
