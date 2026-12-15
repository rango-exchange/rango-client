import type { HistoryItem, SelectedWallet } from '@rango-dev/sdk';
import type { SwapResult } from 'rango-sdk';

import { timeSince } from './time';

export function getCurrentStepIndex(item: HistoryItem): number {
  return item._storage.finishedSwapSteps;
}

export function getSwapsOf(item: HistoryItem): SwapResult[] {
  return item._storage.data.result?.swaps ?? [];
}

export function getCurrentSwap(item: HistoryItem): SwapResult | null {
  return item._storage.data.result.swaps[getCurrentStepIndex(item)] ?? null;
}

export function getStepWallet(item: HistoryItem): SelectedWallet | null {
  const currentSwap = getCurrentSwap(item);
  if (!currentSwap) {
    return null;
  }
  return (
    item._storage.data.selectedWallets[currentSwap.from.blockchain] ?? null
  );
}

export function getBlockedWallet(item: HistoryItem): {
  blockchain: string;
  address: string;
  walletId: string;
  derivationPath?: string;
} | null {
  const { blocked } = item._queue;
  const { derivationPaths } = item._storage.options;
  if (blocked) {
    const { blockchain, address } = blocked.metadata;
    const walletId = item._storage.data.selectedWallets[blockchain]?.walletId;
    return walletId
      ? {
          blockchain,
          address,
          walletId,
          derivationPath: derivationPaths?.[blockchain],
        }
      : null;
  }
  const stepWallet = getStepWallet(item);
  const blockchain = getCurrentSwap(item)?.from.blockchain;
  if (!stepWallet || !blockchain) {
    return null;
  }
  return {
    blockchain,
    address: stepWallet.address,
    walletId: stepWallet.walletId,
    derivationPath: derivationPaths?.[blockchain],
  };
}

export function getSwapDateOf(item: HistoryItem): string {
  return timeSince(item._storage.finishedAt ?? item._queue.createdAt);
}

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

export function hasRunningSwap(items: HistoryItem[]): boolean {
  return items.some(({ _queue }) => _queue.status === 'RUNNING');
}

export function getOutputAmount(item: HistoryItem): string {
  const { swaps } = item._storage.data.result;
  const lastSwap = swaps[swaps.length - 1];
  const received =
    item._storage.transactions[`s${swaps.length}`]?.execution.result.checkResult
      ?.outputAmount;
  return received || lastSwap?.toAmount || '';
}
