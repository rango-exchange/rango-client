import type { Meta, RetryQuote } from '../../store/quote';
import type { FindToken } from '../../store/slices/data';
import type { HistoryItem } from '@rango-dev/sdk';

import { sdk } from '../../services/sdk';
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

  public getAllSwaps(): HistoryItem[] {
    return this.items;
  }

  public getCurrentStep(item: HistoryItem) {
    return getCurrentSwap(item);
  }

  public getCurrentStepWallet(item: HistoryItem) {
    return getStepWallet(item);
  }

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
