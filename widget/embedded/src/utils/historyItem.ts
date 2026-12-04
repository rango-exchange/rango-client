import type { HistoryItem, SelectedWallet } from '@rango-dev/sdk';
import type { SwapResult } from 'rango-sdk';

import { timeSince } from './time';

/*
 * Reads on a Swap as the SDK's Swap history stores it (`HistoryItem`).
 */

/** The 0-based index of the Swap's current step: the number of finished swap steps. */
export function getCurrentStepIndex(item: HistoryItem): number {
  return item._storage.finishedSwapSteps;
}

/** The confirmed quote's swaps, one per step. */
export function getSwapsOf(item: HistoryItem): SwapResult[] {
  return item._storage.data.result?.swaps ?? [];
}

/** The confirmed quote's swap at the current step index, or `null` once every step finished. */
export function getCurrentSwap(item: HistoryItem): SwapResult | null {
  return item._storage.data.result.swaps[getCurrentStepIndex(item)] ?? null;
}

/** The confirmed quote's selected wallet for the current swap's source blockchain, or `null` when there is none. */
export function getStepWallet(item: HistoryItem): SelectedWallet | null {
  const currentSwap = getCurrentSwap(item);
  if (!currentSwap) {
    return null;
  }
  return (
    item._storage.data.selectedWallets[currentSwap.from.blockchain] ?? null
  );
}

/** The Swap's finish time once it ended, else its creation time, formatted for display. */
export function getSwapDateOf(item: HistoryItem): string {
  return timeSince(item._storage.finishedAt ?? item._queue.createdAt);
}

/** The Swap's status as the history list shows it: a blocked or pending Swap is still in progress, a canceled one failed. */
export function getListStatus(
  item: HistoryItem
): 'running' | 'failed' | 'success' {
  switch (item._queue.status) {
    case 'SUCCESS':
      return 'success';
    case 'FAILED':
    case 'CANCELED':
      return 'failed';
    case 'PENDING':
    case 'RUNNING':
    case 'BLOCKED':
      return 'running';
  }
}

/** Whether any Swap in the list is RUNNING. */
export function hasRunningSwap(items: HistoryItem[]): boolean {
  return items.some(({ _queue }) => _queue.status === 'RUNNING');
}

/** The Swap's output amount: what its last step received once known, else what the confirmed quote expected. */
export function getOutputAmount(item: HistoryItem): string {
  const { swaps } = item._storage.data.result;
  const lastSwap = swaps[swaps.length - 1];
  // Transaction ids count steps from 1.
  const received =
    item._storage.transactions[`s${swaps.length}`]?.execution.result.checkResult
      ?.outputAmount;
  return received || lastSwap?.toAmount || '';
}
