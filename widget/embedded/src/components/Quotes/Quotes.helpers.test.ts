/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { QuoteEntry } from '@rango-dev/sdk';

import { SdkError } from '@rango-dev/sdk';
import { beforeEach, describe, expect, test } from 'vitest';

import { createFakeSdk, createQuoteEntry } from '../../test-utils/fakeSdk';

import { getSortedQuotes } from './Quotes.helpers';

const fakeSdk = createFakeSdk();

const ROUTE = 'route-1';

function entry(
  requestId: string,
  score: number,
  extra: Partial<QuoteEntry['metadata']> = {}
): QuoteEntry {
  const { data, metadata } = createQuoteEntry({ requestId });
  return {
    data,
    metadata: {
      ...metadata,
      scores: [{ preferenceType: 'SMART', score }],
      ...extra,
    },
  };
}

const unknownPrice = [
  { type: 'UNKNOWN_PRICE' },
] as QuoteEntry['metadata']['warnings'];
const slippageError = () =>
  new SdkError('UNKNOWN_SLIPPAGE', 'slippage', {
    metadata: { swapIndex: 0 },
  });

function cachedEntries() {
  return fakeSdk.readQuotes(ROUTE).data;
}

function sortedQuotes() {
  return getSortedQuotes(cachedEntries(), 'SMART');
}

beforeEach(() => {
  fakeSdk.clear();
  fakeSdk.addQuotes(ROUTE, [
    entry('plain', 1),
    entry('warned', 3, { warnings: unknownPrice }),
    entry('failed', 2, { warnings: unknownPrice, error: slippageError() }),
    entry('no-result', 0, {
      error: new SdkError('NO_RESULT', 'none', { metadata: {} }),
    }),
  ]);
});

describe('the sorted quotes', () => {
  test('are sorted by score with each quote carrying its own messages', () => {
    expect(
      sortedQuotes().map(({ quote, error, warning }) => [
        quote.requestId,
        error?.type ?? null,
        warning?.type ?? null,
      ])
    ).toEqual([
      ['warned', null, 'UNKNOWN_PRICE'],
      ['failed', 'UNKNOWN_SLIPPAGE', 'UNKNOWN_PRICE'],
      ['plain', null, null],
      ['no-result', null, null],
    ]);
  });

  test('leave the order of the passed entries alone', () => {
    const entries = cachedEntries();

    getSortedQuotes(entries, 'SMART');

    expect(entries.map(({ metadata }) => metadata.requestId)).toEqual([
      'plain',
      'warned',
      'failed',
      'no-result',
    ]);
  });
});
