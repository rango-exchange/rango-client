import type { SelectedQuote } from '../types';
import type { QuoteEntry } from '@rango-dev/sdk';

import { useQuoteStore } from '../store/quote';

/*
 * The only way the quote view re-render tests read the Selected quote and the Quote list.
 * A refactor of how the views are exposed changes these two wrappers, not the tests.
 */
export function useSelectedQuoteView(): SelectedQuote | null {
  return useQuoteStore().use.selectedQuote();
}

export function useQuoteListView(): readonly QuoteEntry[] {
  return useQuoteStore().use.quotes();
}
