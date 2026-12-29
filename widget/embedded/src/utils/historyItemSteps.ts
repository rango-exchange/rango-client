import type { ConvertedToken } from '../types';
import type { ExecutionTransaction, HistoryItem } from '@rango-dev/sdk';

import { getCurrentStepIndex } from './historyItem';

export type HistoryItemStatus = HistoryItem['_queue']['status'];

export function isSwapEnded(item: HistoryItem): boolean {
  const { status } = item._queue;
  return status === 'SUCCESS' || status === 'FAILED' || status === 'CANCELED';
}

export function isSwapFailed(item: HistoryItem): boolean {
  const { status } = item._queue;
  return status === 'FAILED' || status === 'CANCELED';
}

export type StepStatus =
  | 'not_started'
  | 'running'
  | 'blocked'
  | 'failed'
  | 'success';

export function getStepStatusOf(item: HistoryItem, index: number): StepStatus {
  const currentStepIndex = getCurrentStepIndex(item);
  if (index < currentStepIndex) {
    return 'success';
  }
  if (index > currentStepIndex) {
    return 'not_started';
  }
  switch (item._queue.status) {
    case 'FAILED':
    case 'CANCELED':
      return 'failed';
    case 'BLOCKED':
      return 'blocked';
    case 'SUCCESS':
      return 'success';
    case 'PENDING':
    case 'RUNNING':
      return 'running';
  }
}

export function getStepTransactionsOf(
  item: HistoryItem,
  index: number
): ExecutionTransaction[] {
  const transactions = Object.values(item._storage.transactions).filter(
    ({ step }) => step === index + 1
  );
  return [
    ...transactions.filter(({ data }) => data.type === 'prerequisite'),
    ...transactions.filter(({ data }) => data.type === 'tx'),
  ];
}

export function getStepTxOf(
  item: HistoryItem,
  index: number
): ExecutionTransaction | undefined {
  return getStepTransactionsOf(item, index).find(
    ({ data }) => data.type === 'tx'
  );
}

export function getStepExplorerUrlsOf(
  item: HistoryItem,
  index: number
): { url: string; description: string | null }[] {
  return (
    getStepTxOf(item, index)?.execution.result.checkResult?.explorerUrl ?? []
  );
}

export const APPROVE_PREREQUISITE_TYPES = ['EVM_APPROVE', 'TRON_APPROVE'];

function isApprovalTransaction(transaction: ExecutionTransaction) {
  return (
    transaction.data.type === 'prerequisite' &&
    APPROVE_PREREQUISITE_TYPES.includes(transaction.data.value.type)
  );
}

export type StepProgress =
  | 'approval_signing'
  | 'approval_waiting'
  | 'tx_signing'
  | null;

export function getCurrentStepProgressOf(item: HistoryItem): StepProgress {
  const index = getCurrentStepIndex(item);
  const approvals = getStepTransactionsOf(item, index).filter(
    isApprovalTransaction
  );
  if (
    approvals.some(({ execution }) => execution.status === 'sign_requested')
  ) {
    return 'approval_signing';
  }
  if (approvals.some(({ execution }) => execution.status === 'signed')) {
    return 'approval_waiting';
  }
  const tx = getStepTxOf(item, index)?.execution;
  const isWaitingForHash = tx?.status === 'signed' && !tx.result.walletResult;
  if (tx?.status === 'sign_requested' || isWaitingForHash) {
    return 'tx_signing';
  }
  return null;
}

export function getStepOutputAmountOf(
  item: HistoryItem,
  index: number
): string | null {
  return (
    getStepTxOf(item, index)?.execution.result.checkResult?.outputAmount ?? null
  );
}

export function getStepOutputOrExpectedAmountOf(
  item: HistoryItem,
  index: number
): string | null {
  return (
    getStepOutputAmountOf(item, index) ??
    item._storage.data.result?.swaps[index]?.toAmount ??
    null
  );
}

export function getDiagnosisUrlOf(item: HistoryItem): string | null {
  return (
    Object.values(item._storage.transactions).find(
      ({ execution }) => execution.result.checkResult?.diagnosisUrl
    )?.execution.result.checkResult?.diagnosisUrl ?? null
  );
}

export function getLastConvertedTokenOf(item: HistoryItem): ConvertedToken {
  const lastSucceededIndex = getCurrentStepIndex(item) - 1;
  const lastSucceededSwap =
    item._storage.data.result?.swaps[lastSucceededIndex];
  if (!isSwapFailed(item) || !lastSucceededSwap) {
    return null;
  }
  return {
    blockchain: lastSucceededSwap.to.blockchain,
    symbol: lastSucceededSwap.to.symbol,
    address: lastSucceededSwap.to.address,
    outputAmount: getStepOutputAmountOf(item, lastSucceededIndex),
  };
}
