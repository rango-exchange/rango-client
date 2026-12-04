import { describe, expect, test } from 'vitest';

import { createHistoryItem } from '../test-utils/fakeSdk';
import { BNB, ETH, swap, USDT } from '../test-utils/quoteMessageGoldens';

import {
  getCurrentStepIndex,
  getCurrentSwap,
  getStepWallet,
  getSwapDateOf,
} from './historyItem';
import { timeSince } from './time';

const ETH_TO_BSC = swap({ from: ETH, to: BNB });
const BSC_TO_USDT = swap({ from: BNB, to: USDT });
const SELECTED_WALLETS = {
  ETH: { address: '0xa', walletId: 'metamask' },
  BSC: { address: '0xb', walletId: 'okx' },
};

function twoStepSwap(finishedSwapSteps: number) {
  return createHistoryItem({
    requestId: 'request-1',
    swaps: [ETH_TO_BSC, BSC_TO_USDT],
    selectedWallets: SELECTED_WALLETS,
    finishedSwapSteps,
  });
}

describe('getCurrentStepIndex', () => {
  test('is the number of finished swap steps', () => {
    expect(getCurrentStepIndex(twoStepSwap(0))).toBe(0);
    expect(getCurrentStepIndex(twoStepSwap(1))).toBe(1);
  });
});

describe('getCurrentSwap', () => {
  test("is the confirmed quote's swap at the current step index", () => {
    expect(getCurrentSwap(twoStepSwap(0))?.from.blockchain).toBe('ETH');
    expect(getCurrentSwap(twoStepSwap(1))?.from.blockchain).toBe('BSC');
  });

  test('is null once every step finished', () => {
    expect(getCurrentSwap(twoStepSwap(2))).toBeNull();
  });
});

describe('getStepWallet', () => {
  test("is the selected wallet for the current swap's source blockchain", () => {
    expect(getStepWallet(twoStepSwap(0))).toEqual(SELECTED_WALLETS.ETH);
    expect(getStepWallet(twoStepSwap(1))).toEqual(SELECTED_WALLETS.BSC);
  });

  test('is null once every step finished', () => {
    expect(getStepWallet(twoStepSwap(2))).toBeNull();
  });

  test('is null when no wallet is selected for the source blockchain', () => {
    const item = createHistoryItem({
      requestId: 'request-1',
      swaps: [ETH_TO_BSC],
      selectedWallets: { BSC: SELECTED_WALLETS.BSC },
    });
    expect(getStepWallet(item)).toBeNull();
  });
});

describe('getSwapDateOf', () => {
  const CREATED_AT = 1700000000000;
  const FINISHED_AT = 1700000600000;

  test('is the creation time while the swap runs', () => {
    const item = createHistoryItem({
      requestId: 'request-1',
      createdAt: CREATED_AT,
    });
    expect(getSwapDateOf(item)).toBe(timeSince(CREATED_AT));
  });

  test('is the finish time once the swap ended', () => {
    const item = createHistoryItem({
      requestId: 'request-1',
      status: 'SUCCESS',
      createdAt: CREATED_AT,
      finishedAt: FINISHED_AT,
    });
    expect(getSwapDateOf(item)).toBe(timeSince(FINISHED_AT));
  });
});
