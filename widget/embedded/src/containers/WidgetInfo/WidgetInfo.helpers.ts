import type { Meta, RetryQuote } from '../../store/quote';
import type { FindToken } from '../../store/slices/data';
import type { HistoryItem } from '@rango-dev/sdk';

import { sdk } from '../../services/httpService';
import { getCurrentSwap, getStepWallet } from '../../utils/historyItem';
import { createRetryQuoteOf } from '../../utils/quote';

interface WidgetHistoryActions {
  retrySwap: (retryQuote: RetryQuote) => void;
  findToken: FindToken;
}

export class WidgetHistory {
  private items: HistoryItem[];
  private actions: WidgetHistoryActions;

  constructor(items: HistoryItem[], actions: WidgetHistoryActions) {
    this.items = items;
    this.actions = actions;
  }

  /** Swap history, newest first. */
  public getAllSwaps(): HistoryItem[] {
    return this.items;
  }

  /** The confirmed quote's swap for the current step, or `null` once every step finished. */
  public getCurrentStep(item: HistoryItem) {
    return getCurrentSwap(item);
  }

  public getCurrentStepWallet(item: HistoryItem) {
    return getStepWallet(item);
  }

  /** The current swap's source blockchain. */
  public getCurrentStepNetwork(item: HistoryItem) {
    return getCurrentSwap(item)?.from.blockchain ?? null;
  }

  public retry(item: HistoryItem, meta: Meta) {
    const retryQuote = createRetryQuoteOf(
      item,
      meta.blockchains,
      this.actions.findToken
    );

    return this.actions.retrySwap(retryQuote);
  }

  public async cancel(id: string) {
    await sdk().cancel(id);
  }
}
