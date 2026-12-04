import type { Asset } from 'rango-sdk';

import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';

import { eventEmitter } from '../services/eventEmitter';
import { sdk } from '../services/httpService';
import { readView } from '../test-utils/readView';
import { stubSdkTransport } from '../test-utils/sdkTransport';
import { QuoteEventTypes, WidgetEvents } from '../types';

import { useRefuelQuoteStore, useSwapQuoteStore } from './quote';

const ETH: Asset = { blockchain: 'ETH', symbol: 'ETH', address: null };
const USDT: Asset = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
};

const SEARCHES_PAST_REQUEST_LIMIT = 10;
const QUOTES_PER_LARGE_SEARCH = 30;
const LARGE_SEARCHES_PAST_QUOTE_LIMIT = 4;

function result(requestId: string) {
  return {
    requestId,
    outputAmount: '3000',
    resultType: 'OK',
    swaps: [
      {
        from: { ...ETH, usdPrice: 3000 },
        // Gives every quote an UNKNOWN_PRICE warning.
        to: { ...USDT, usdPrice: null },
        fromAmount: '1',
        toAmount: '3000',
        fromAmountMinValue: null,
        fromAmountMaxValue: null,
        fromAmountRestrictionType: 'INCLUSIVE',
        recommendedSlippage: null,
        fee: [],
        estimatedTimeInSeconds: 60,
      },
    ],
    scores: [],
    tags: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
  };
}

const initialSwapState = useSwapQuoteStore.getState();
const initialRefuelState = useRefuelQuoteStore.getState();

// Never reset: the SDK cache is shared by all tests, so each search needs new IDs.
let searches = 0;
let quotesPerSearch: number;

const onQuoteEvent = vi.fn();

type Store = typeof useSwapQuoteStore;

async function search(store: Store) {
  const { data, metadata } = await sdk().quotes(ETH, USDT, '1');
  const requestIds = data.map((entry) => entry.metadata.requestId);
  store.getState().setQuotesResult(metadata.routeId, requestIds[0] ?? null);
  return { routeId: metadata.routeId, requestIds };
}

function readViews(store: Store) {
  return {
    requestIds: readView(store.use.quotes).map(
      ({ metadata }) => metadata.requestId
    ),
    selectedRequestId: readView(store.use.selectedQuote)?.requestId,
    warningType: readView(store.use.warning)?.type,
  };
}

function expectReadable(
  store: Store,
  searched: Awaited<ReturnType<typeof search>>
) {
  const { requestIds } = searched;
  expect(requestIds).toHaveLength(quotesPerSearch);
  expect(readViews(store)).toEqual({
    requestIds,
    selectedRequestId: requestIds[0],
    warningType: 'UNKNOWN_PRICE',
  });
}

async function evictSwapQuoteList(laterSearches: number) {
  const first = await search(useSwapQuoteStore);
  expectReadable(useSwapQuoteStore, first);

  let last = first;
  for (let i = 0; i < laterSearches; i++) {
    last = await search(useRefuelQuoteStore);
  }

  expect(() => sdk().quotes(first.routeId)).toThrow(
    expect.objectContaining({
      name: 'SdkError',
      type: 'INVALID_INPUT',
      metadata: { field: 'routeId', reason: 'NOT_FOUND' },
    })
  );
  return { first, last };
}

beforeAll(async () => {
  await stubSdkTransport(() => {
    searches += 1;
    const routeId = `route-${searches}`;
    return {
      from: ETH,
      to: USDT,
      requestAmount: '1',
      routeId,
      results: Array.from({ length: quotesPerSearch }, (_, index) =>
        result(`${routeId}-request-${index}`)
      ),
      diagnosisMessages: [],
      error: null,
      errorCode: null,
      traceId: null,
    };
  });
});

beforeEach(() => {
  useSwapQuoteStore.setState(initialSwapState, true);
  useRefuelQuoteStore.setState(initialRefuelState, true);
  useSwapQuoteStore.getState().setInputAmount('1');
  useRefuelQuoteStore.getState().setInputAmount('1');
});

afterEach(() => {
  eventEmitter.off(WidgetEvents.QuoteEvent, onQuoteEvent);
  onQuoteEvent.mockReset();
});

describe('a quote list evicted by searches in the other mode', () => {
  test.each([
    ['request', 2, SEARCHES_PAST_REQUEST_LIMIT],
    ['quote', QUOTES_PER_LARGE_SEARCH, LARGE_SEARCHES_PAST_QUOTE_LIMIT],
  ])(
    'leaves the swap views empty and the refuel views readable past the %s limit',
    async (_, quotes, laterSearches) => {
      quotesPerSearch = quotes;
      const { last } = await evictSwapQuoteList(laterSearches);

      expect(readView(useSwapQuoteStore.use.quotes)).toEqual([]);
      expect(readView(useSwapQuoteStore.use.selectedQuote)).toBeNull();
      expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
      expectReadable(useRefuelQuoteStore, last);
    }
  );

  test('still lets a different quote id be selected', async () => {
    quotesPerSearch = 2;
    const { first } = await evictSwapQuoteList(SEARCHES_PAST_REQUEST_LIMIT);
    const otherId = first.requestIds[1] as string;

    expect(() =>
      useSwapQuoteStore.getState().setSelectedQuoteId(otherId)
    ).not.toThrow();

    expect(useSwapQuoteStore.getState().selectedQuoteId).toBe(otherId);
  });

  test('emits a null quote output update when a different quote id is selected', async () => {
    quotesPerSearch = 2;
    const { first } = await evictSwapQuoteList(SEARCHES_PAST_REQUEST_LIMIT);
    eventEmitter.on(WidgetEvents.QuoteEvent, onQuoteEvent);

    useSwapQuoteStore
      .getState()
      .setSelectedQuoteId(first.requestIds[1] as string);

    expect(onQuoteEvent.mock.calls).toEqual([
      [{ type: QuoteEventTypes.QUOTE_OUTPUT_UPDATE, payload: null }],
    ]);
  });
});
