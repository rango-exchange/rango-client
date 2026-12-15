import type { QuoteSdkWarning, SelectedQuote } from '../../types';
import type { AnySdkError, QuoteEntry } from '@rango-dev/sdk';
import type { PreferenceType } from 'rango-sdk';

import { sortQuotesBy, toSelectedQuote } from '../../utils/quote';
import { getQuoteErrorAndWarning } from '../../utils/sdkErrorsAndWarnings';

export type SortedQuote = {
  quote: SelectedQuote;
  error: AnySdkError | null;
  warning: QuoteSdkWarning | null;
};

export function getSortedQuotes(
  entries: readonly QuoteEntry[],
  sortStrategy: PreferenceType
): SortedQuote[] {
  const entriesByQuote = new Map(
    entries.map((entry) => [toSelectedQuote(entry), entry])
  );
  const quotes = Array.from(entriesByQuote.keys());
  return sortQuotesBy(sortStrategy, quotes).map((quote) => ({
    quote,
    ...getQuoteErrorAndWarning(entriesByQuote.get(quote)),
  }));
}
