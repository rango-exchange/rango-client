import type { ConvertedToken } from '../types';
import type { ExecutionTransaction, HistoryItem } from '@rango-dev/sdk';

import { getCurrentStepIndex } from './historyItem';

/*
 * Per-step reads on a `HistoryItem`, for the swap details.
 * Step indexes are 0-based, as in `getCurrentStepIndex`; the stored transactions count steps from 1.
 */

export type HistoryItemStatus = HistoryItem['_queue']['status'];

/** Whether the Swap succeeded, failed or was canceled: it can be deleted and no longer canceled. */
export function isSwapEnded(item: HistoryItem): boolean {
  const { status } = item._queue;
  return status === 'SUCCESS' || status === 'FAILED' || status === 'CANCELED';
}

/** Whether the Swap failed or was canceled. */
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

/** Where the step at `index` stands: steps before the current one succeeded, steps after it haven't started. */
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

/** The step's stored transactions: its Prerequisites, then its main `tx`. */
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

/** The step's main `tx` entry, or `undefined` before it is fetched. */
export function getStepTxOf(
  item: HistoryItem,
  index: number
): ExecutionTransaction | undefined {
  return getStepTransactionsOf(item, index).find(
    ({ data }) => data.type === 'tx'
  );
}

/** The explorer links of every transaction of the step, in order. */
export function getStepExplorerUrlsOf(
  item: HistoryItem,
  index: number
): { url: string; description: string | null }[] {
  return getStepTransactionsOf(item, index).flatMap(
    ({ execution }) => execution.result.checkResult?.explorerUrl ?? []
  );
}

/** The step's output amount once Rango reported it, else `null`. */
export function getStepOutputAmountOf(
  item: HistoryItem,
  index: number
): string | null {
  return (
    getStepTxOf(item, index)?.execution.result.checkResult?.outputAmount ?? null
  );
}

/** The step's output amount once known, else the quote's estimate. */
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

/** The first diagnosis page Rango gave for any transaction of the Swap. */
export function getDiagnosisUrlOf(item: HistoryItem): string | null {
  return (
    Object.values(item._storage.transactions).find(
      ({ execution }) => execution.result.checkResult?.diagnosisUrl
    )?.execution.result.checkResult?.diagnosisUrl ?? null
  );
}

/** Whether the wallet was already asked to sign the current step's `tx`: its entry is past `not_started`. */
export function hasAskedToSignCurrentStep(item: HistoryItem): boolean {
  const status = getStepTxOf(item, getCurrentStepIndex(item))?.execution.status;
  return !!status && status !== 'not_started';
}

/** The token of the last succeeded step of a failed Swap, which stays in the user's wallet; else `null`. */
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
