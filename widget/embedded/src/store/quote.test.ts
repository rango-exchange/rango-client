import { SdkError } from '@rango-dev/sdk';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { eventEmitter } from '../services/eventEmitter';
import {
  createConfirmResult,
  createFakeSdk,
  createQuoteEntry,
  createSwap,
} from '../test-utils/fakeSdk';
import { readView } from '../test-utils/readView';
import { QuoteEventTypes, WidgetEvents } from '../types';

import { useSwapQuoteStore } from './quote';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

const initialState = useSwapQuoteStore.getState();
const fakeSdk = createFakeSdk();
fake.sdk = fakeSdk;

const ROUTE = 'route-1';

function store() {
  return useSwapQuoteStore.getState();
}

function selectedView() {
  return readView(useSwapQuoteStore.use.selectedQuote);
}

beforeEach(() => {
  fakeSdk.clear();
  useSwapQuoteStore.setState(initialState, true);
  store().setInputAmount('1');
});

describe('setQuotesResult', () => {
  test('writes the list id and the default selection, and recomputes output and usd values from the cached quote', () => {
    fakeSdk.addQuotes(ROUTE, [
      createQuoteEntry({
        requestId: 'a',
        requestAmount: '1',
        outputAmount: '2000',
        swaps: [createSwap({ fromUsdPrice: 2000, toUsdPrice: 0.5 })],
      }),
    ]);

    store().setQuotesResult(ROUTE, 'a');

    expect(store().quoteRouteId).toBe(ROUTE);
    expect(store().selectedQuoteId).toBe('a');
    expect(store().outputAmount?.toString()).toBe('2000');
    expect(store().inputUsdValue?.toString()).toBe('2000');
    expect(store().outputUsdValue?.toString()).toBe('1000');
    expect(selectedView()?.requestId).toBe('a');
  });
});

describe('confirmed quote', () => {
  test('keeps the id and recomputes from the confirmed quote', () => {
    fakeSdk.addQuotes(ROUTE, [
      createQuoteEntry({ requestId: 'a', outputAmount: '2000' }),
    ]);
    store().setQuotesResult(ROUTE, 'a');
    fakeSdk.addConfirmed(
      createConfirmResult({
        requestId: 'a',
        outputAmount: '1990',
        swaps: [createSwap({ fromUsdPrice: 2000, toUsdPrice: 1 })],
      })
    );

    store().setSelectedQuoteId('a');

    expect(store().selectedQuoteId).toBe('a');
    expect(store().outputAmount?.toString()).toBe('1990');
    expect(store().outputUsdValue?.toString()).toBe('1990');
    expect(selectedView()?.outputAmount).toBe('1990');
  });

  test('keeps the confirmed quote on a card click after a confirm', () => {
    fakeSdk.addQuotes(ROUTE, [
      createQuoteEntry({ requestId: 'a', outputAmount: '2000' }),
    ]);
    store().setQuotesResult(ROUTE, 'a');
    fakeSdk.addConfirmed(
      createConfirmResult({ requestId: 'a', outputAmount: '1990' })
    );
    store().setSelectedQuoteId('a');

    store().setSelectedQuoteId('a');

    expect(store().selectedQuoteId).toBe('a');
    expect(store().outputAmount?.toString()).toBe('1990');
    expect(selectedView()?.outputAmount).toBe('1990');
  });
});

describe('the quote output update event', () => {
  function recordOutputUpdates() {
    const payloads: unknown[] = [];
    const listener = (event: { type: string; payload?: unknown }) => {
      if (event.type === QuoteEventTypes.QUOTE_OUTPUT_UPDATE) {
        payloads.push(event.payload);
      }
    };
    eventEmitter.on(WidgetEvents.QuoteEvent, listener);
    return {
      payloads,
      stop: () => eventEmitter.off(WidgetEvents.QuoteEvent, listener),
    };
  }

  test('emits once per change of request id, with a payload built from the cached quote', () => {
    const a = createQuoteEntry({ requestId: 'a', outputAmount: '2000' });
    const b = createQuoteEntry({ requestId: 'b', outputAmount: '1500' });
    fakeSdk.addQuotes(ROUTE, [a, b]);
    const recorder = recordOutputUpdates();

    store().setQuotesResult(ROUTE, 'a');
    store().setSelectedQuoteId('b');
    recorder.stop();

    expect(recorder.payloads).toEqual([
      {
        requestAmount: '1',
        swaps: a.data.swaps,
        outputAmount: '2000',
        resultType: 'OK',
        tags: a.metadata.tags,
      },
      {
        requestAmount: '1',
        swaps: b.data.swaps,
        outputAmount: '1500',
        resultType: 'OK',
        tags: b.metadata.tags,
      },
    ]);
  });

  test('emits nothing on a confirm or a re-fetch with the same request id', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    const recorder = recordOutputUpdates();

    fakeSdk.addConfirmed(createConfirmResult({ requestId: 'a' }));
    store().setSelectedQuoteId('a');
    fakeSdk.addQuotes('route-2', [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult('route-2', 'a');
    recorder.stop();

    expect(recorder.payloads).toEqual([]);
  });

  test('emits a null payload when the selection is cleared', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    const recorder = recordOutputUpdates();

    store().resetQuote();
    recorder.stop();

    expect(recorder.payloads).toEqual([null]);
  });
});

describe('resetQuote', () => {
  test('clears the selection and the list id', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');

    store().resetQuote();

    expect(store().selectedQuoteId).toBeNull();
    expect(store().quoteRouteId).toBeNull();
    expect(selectedView()).toBeNull();
  });
});

describe('positive-amount guard', () => {
  test('writes no selection without a positive amount, but still writes the list id of a quotes result', () => {
    fakeSdk.addQuotes(ROUTE, [
      createQuoteEntry({ requestId: 'a' }),
      createQuoteEntry({ requestId: 'b' }),
    ]);
    store().setQuotesResult(ROUTE, 'a');
    store().setInputAmount('0');
    const before = store();

    store().setSelectedQuoteId('b');
    store().setQuotesResult('route-2', 'b');

    expect(store().selectedQuoteId).toBe(before.selectedQuoteId);
    expect(store().outputAmount).toBe(before.outputAmount);
    expect(store().quoteRouteId).toBe('route-2');
  });

  test('writes only the selection for an id that cannot be resolved', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    const before = store();

    store().setSelectedQuoteId('missing');

    expect(store().selectedQuoteId).toBe('missing');
    expect(store().outputAmount).toBe(before.outputAmount);
    expect(store().outputUsdValue).toBe(before.outputUsdValue);
    expect(store().inputUsdValue).toBe(before.inputUsdValue);
    expect(selectedView()).toBeNull();
  });
});

describe('a quote list read that fails for another reason', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each([
    [
      'an invalid request ID',
      new SdkError('INVALID_INPUT', 'invalid request ID', {
        metadata: { field: 'requestId', reason: 'NOT_FOUND' },
      }),
    ],
    [
      'a different SDK error type',
      new SdkError('REQUEST_FAILED', 'request failed'),
    ],
    ['a plain error', new Error('plain error')],
  ])('still throws on %s', (_, error) => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    vi.spyOn(fakeSdk, 'readQuotes').mockImplementation(() => {
      throw error;
    });

    let thrown: unknown;
    try {
      store().setSelectedQuoteId('b');
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBe(error);
  });
});

describe('reading from the cache', () => {
  test('writes a new state object on every confirm', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    fakeSdk.addConfirmed(createConfirmResult({ requestId: 'a' }));

    store().setSelectedQuoteId('a');
    const first = store();
    store().setSelectedQuoteId('a');
    const second = store();

    expect(second).not.toBe(first);
    expect(second.selectedQuoteId).toBe('a');
  });

  test('resolves a re-confirmed quote to the latest confirmed result', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    fakeSdk.addConfirmed(
      createConfirmResult({ requestId: 'a', outputAmount: '1990' })
    );
    store().setSelectedQuoteId('a');
    const swap = createSwap({ fromUsdPrice: 1900, toUsdPrice: 1 });
    fakeSdk.addConfirmed(
      createConfirmResult({
        requestId: 'a',
        outputAmount: '1980',
        swaps: [swap],
      })
    );

    store().setSelectedQuoteId('a');

    expect(selectedView()?.outputAmount).toBe('1980');
    expect(selectedView()?.swaps).toEqual([{ ...swap, toAmount: '1980' }]);
  });

  test('keeps the selected id across unrelated store updates', () => {
    fakeSdk.addQuotes(ROUTE, [createQuoteEntry({ requestId: 'a' })]);
    store().setQuotesResult(ROUTE, 'a');
    fakeSdk.addConfirmed(createConfirmResult({ requestId: 'a' }));
    store().setSelectedQuoteId('a');
    const before = store().selectedQuoteId;

    fakeSdk.addQuotes('route-2', [createQuoteEntry({ requestId: 'c' })]);
    store().setQuoteWalletConfirmed(true);

    expect(store().selectedQuoteId).toBe(before);
  });
});
