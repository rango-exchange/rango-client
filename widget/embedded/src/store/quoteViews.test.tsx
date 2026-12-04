import type { QuoteEntry } from '@rango-dev/sdk';

import { SdkError } from '@rango-dev/sdk';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  createConfirmResult,
  createFakeSdk,
  createQuoteEntry,
} from '../test-utils/fakeSdk';
import {
  expectListUnchanged,
  expectSelectedUnchanged,
  host,
  latest,
  listRendersSince,
  listValues,
  type Mark,
  mark,
  mountHost,
  probes,
  selectedRendersSince,
  selectedValues,
  unmountHost,
} from '../test-utils/quoteViewProbes';
import { readView } from '../test-utils/readView';
import { toSelectedQuote } from '../utils/quote';

import { useRefuelQuoteStore, useSwapQuoteStore } from './quote';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

const initialSwapState = useSwapQuoteStore.getState();
const initialRefuelState = useRefuelQuoteStore.getState();
const fakeSdk = createFakeSdk();
fake.sdk = fakeSdk;

const ROUTE = 'route-1';
const OTHER_ROUTE = 'route-2';
const REFUEL_ROUTE = 'refuel-route-1';

function swap() {
  return useSwapQuoteStore.getState();
}

function refuel() {
  return useRefuelQuoteStore.getState();
}

let defaultSwapQuote: QuoteEntry;
let otherSwapQuote: QuoteEntry;
let defaultRefuelQuote: QuoteEntry;
let otherRefuelQuote: QuoteEntry;

function expectListOf(entries: QuoteEntry[]) {
  expect(latest(listValues)).toEqual(entries);
}

function confirm(requestId: string, outputAmount: string) {
  fakeSdk.addConfirmed(createConfirmResult({ requestId, outputAmount }));
  act(() => {
    swap().setSelectedQuoteId(requestId);
  });
}

beforeEach(() => {
  fakeSdk.clear();
  useSwapQuoteStore.setState(initialSwapState, true);
  useRefuelQuoteStore.setState(initialRefuelState, true);
  swap().setInputAmount('1');
  refuel().setInputAmount('1');

  defaultSwapQuote = createQuoteEntry({ requestId: 'a', outputAmount: '2000' });
  otherSwapQuote = createQuoteEntry({ requestId: 'b', outputAmount: '1500' });
  defaultRefuelQuote = createQuoteEntry({ requestId: 'r', outputAmount: '10' });
  otherRefuelQuote = createQuoteEntry({ requestId: 's', outputAmount: '20' });
  fakeSdk.addQuotes(ROUTE, [defaultSwapQuote, otherSwapQuote]);
  fakeSdk.addQuotes(REFUEL_ROUTE, [defaultRefuelQuote, otherRefuelQuote]);
  swap().setQuotesResult(ROUTE, 'a');
  refuel().setQuotesResult(REFUEL_ROUTE, 'r');

  mountHost();
});

afterEach(() => {
  unmountHost();
});

describe('on mount', () => {
  test('reads the selected list quote and the cached quote list', () => {
    expect(latest(selectedValues)).toEqual(toSelectedQuote(defaultSwapQuote));
    expectListOf([defaultSwapQuote, otherSwapQuote]);
  });
});

describe('unrelated quote store updates', () => {
  test.each([
    ['an amount change', () => swap().setInputAmount('2')],
    ['a wallets change', () => swap().setSelectedWallets([])],
    ['a wallets confirmation', () => swap().setQuoteWalletConfirmed(true)],
    ['a warnings confirmation', () => swap().setQuoteWarningsConfirmed(true)],
    ['a custom destination change', () => swap().setCustomDestination('0x1')],
    ['an alerts reset', () => swap().resetAlerts()],
  ])('skips a render of both views on %s', (_, update) => {
    const before = mark();

    act(update);

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('skips a render of both views on an amount change while a confirmed view is shown', () => {
    confirm('a', '1990');
    const before = mark();

    act(() => {
      swap().setInputAmount('2');
      swap().setQuoteWalletConfirmed(true);
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });
});

describe('updates outside the quote store', () => {
  test('skips a render of both views when the host re-renders', () => {
    const before = mark();

    act(() => {
      host.rerender();
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('skips a render of both views on an update to the quote store of the other mode', () => {
    const before = mark();

    act(() => {
      refuel().setInputAmount('3');
      fakeSdk.addQuotes('refuel-route-2', [
        createQuoteEntry({ requestId: 't' }),
      ]);
      refuel().setQuotesResult('refuel-route-2', 't');
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('skips a render of both views on a cache write for another route', () => {
    const before = mark();

    act(() => {
      fakeSdk.addQuotes(OTHER_ROUTE, [createQuoteEntry({ requestId: 'c' })]);
      fakeSdk.addConfirmed(createConfirmResult({ requestId: 'b' }));
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('keeps both views on an unrelated update after a cache write for another route', () => {
    const before = mark();

    act(() => {
      fakeSdk.addQuotes(OTHER_ROUTE, [createQuoteEntry({ requestId: 'c' })]);
    });
    act(() => {
      swap().setInputAmount('2');
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });
});

describe('a re-render of the reading component for an outside reason', () => {
  function rerenderProbes() {
    act(() => {
      probes.rerenderSelected();
      probes.rerenderList();
    });
  }

  function expectBothViewsKept(before: Mark) {
    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toBe(before.selected);
    expect(listRendersSince(before)).toBe(1);
    expect(latest(listValues)).toBe(before.list);
  }

  test('keeps both view references while a list quote is selected', () => {
    const before = mark();

    rerenderProbes();

    expect(latest(selectedValues)).toEqual(toSelectedQuote(defaultSwapQuote));
    expectBothViewsKept(before);
  });

  test('keeps both view references while a confirmed view is shown', () => {
    confirm('a', '1990');
    const before = mark();

    rerenderProbes();

    expect(latest(selectedValues)?.outputAmount).toBe('1990');
    expectBothViewsKept(before);
  });

  test('keeps the quote list reference on repeated re-renders', () => {
    const before = mark();

    act(() => {
      probes.rerenderList();
    });
    act(() => {
      probes.rerenderList();
    });

    expect(listRendersSince(before)).toBe(2);
    expect(listValues[listValues.length - 2]).toBe(before.list);
    expect(latest(listValues)).toBe(before.list);
    expectListOf([defaultSwapQuote, otherSwapQuote]);
  });

  test('keeps both view references after a quote reset', () => {
    act(() => {
      swap().resetQuote();
    });
    const before = mark();

    rerenderProbes();

    expect(latest(selectedValues)).toBeNull();
    expect(latest(listValues)).toEqual([]);
    expectBothViewsKept(before);
  });
});

describe('a new quote result', () => {
  test('renders both views once with the new result', () => {
    const c = createQuoteEntry({ requestId: 'c', outputAmount: '2100' });
    const d = createQuoteEntry({ requestId: 'd', outputAmount: '1900' });
    fakeSdk.addQuotes(OTHER_ROUTE, [c, d]);
    const before = mark();

    act(() => {
      swap().setQuotesResult(OTHER_ROUTE, 'c');
    });

    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(c));
    expect(listRendersSince(before)).toBe(1);
    expect(latest(listValues)).not.toBe(before.list);
    expectListOf([c, d]);
  });
});

describe('a card click', () => {
  test('renders the selected quote once with the clicked quote and skips a render of the list', () => {
    const before = mark();

    act(() => {
      swap().setSelectedQuoteId('b');
    });

    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(otherSwapQuote));
    expectListUnchanged(before);
  });

  test('selects a quote that has an error', () => {
    const { data, metadata } = createQuoteEntry({ requestId: 'failed' });
    const error = new SdkError('UNKNOWN_SLIPPAGE', 'slippage', {
      metadata: { swapIndex: 0 },
    });
    const failed: QuoteEntry = {
      data,
      metadata: {
        ...metadata,
        warnings: [{ type: 'UNKNOWN_PRICE', message: '' }],
        error,
      },
    };
    fakeSdk.addQuotes(OTHER_ROUTE, [defaultSwapQuote, failed]);
    act(() => {
      swap().setQuotesResult(OTHER_ROUTE, 'a');
    });

    act(() => {
      swap().setSelectedQuoteId('failed');
    });

    expect(latest(selectedValues)).toEqual(toSelectedQuote(failed));
    expect(latest(listValues)[1]?.metadata.error).toMatchObject({
      type: 'UNKNOWN_SLIPPAGE',
      metadata: { swapIndex: 0 },
    });
    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
  });
});

describe('a confirm', () => {
  test('renders both views once with the confirmed quote', () => {
    const before = mark();

    confirm('a', '1990');

    expect(selectedRendersSince(before)).toBe(1);
    const view = latest(selectedValues);
    expect(view).not.toBe(before.selected);
    expect(view?.requestId).toBe('a');
    expect(view?.outputAmount).toBe('1990');
    expect(listRendersSince(before)).toBe(1);
    expect(latest(listValues)[0]?.data.swaps[0]?.toAmount).toBe('1990');
    expect(latest(listValues)[1]).toEqual(otherSwapQuote);
  });

  test('renders both views once with the new result on a re-confirm', () => {
    confirm('a', '1990');
    const before = mark();

    confirm('a', '1980');

    expect(selectedRendersSince(before)).toBe(1);
    const view = latest(selectedValues);
    expect(view).not.toBe(before.selected);
    expect(view?.requestId).toBe('a');
    expect(view?.outputAmount).toBe('1980');
    expect(listRendersSince(before)).toBe(1);
    expect(latest(listValues)[0]?.data.swaps[0]?.toAmount).toBe('1980');
  });
});

describe('clearing', () => {
  test('renders both views once with nothing on a quote reset', () => {
    const before = mark();

    act(() => {
      swap().resetQuote();
    });

    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toBeNull();
    expect(listRendersSince(before)).toBe(1);
    expect(latest(listValues)).toEqual([]);
  });

  test('renders the selected quote once with nothing on an amount clear and keeps the list', () => {
    const before = mark();

    act(() => {
      swap().setInputAmount('');
    });

    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toBeNull();
    expectListUnchanged(before);
  });
});

describe('a swap mode switch', () => {
  test('follows the quote store of the other mode and back', () => {
    const before = mark();

    act(() => {
      host.switchMode('refuel');
    });

    expect(selectedRendersSince(before)).toBeGreaterThanOrEqual(1);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(defaultRefuelQuote));
    expect(listRendersSince(before)).toBeGreaterThanOrEqual(1);
    expectListOf([defaultRefuelQuote, otherRefuelQuote]);

    const inRefuel = mark();

    act(() => {
      host.switchMode('swap');
    });

    expect(selectedRendersSince(inRefuel)).toBeGreaterThanOrEqual(1);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(defaultSwapQuote));
    expect(listRendersSince(inRefuel)).toBeGreaterThanOrEqual(1);
    expectListOf([defaultSwapQuote, otherSwapQuote]);
  });

  test('skips a render of both views on an update to the store of the mode left', () => {
    act(() => {
      host.switchMode('refuel');
    });
    const before = mark();

    act(() => {
      swap().setSelectedQuoteId('b');
    });

    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('renders the selected quote once on a card click in the new mode', () => {
    act(() => {
      host.switchMode('refuel');
    });
    const before = mark();

    act(() => {
      refuel().setSelectedQuoteId('s');
    });

    expect(selectedRendersSince(before)).toBe(1);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(otherRefuelQuote));
    expectListUnchanged(before);
  });
});

describe('the warning view', () => {
  const UNKNOWN_PRICE = { type: 'UNKNOWN_PRICE', message: '' } as const;

  function selectWarned(extra: Partial<QuoteEntry['metadata']> = {}) {
    const { data, metadata } = createQuoteEntry({ requestId: 'w' });
    const warned: QuoteEntry = {
      data,
      metadata: { ...metadata, warnings: [UNKNOWN_PRICE], ...extra },
    };
    fakeSdk.addQuotes(OTHER_ROUTE, [warned]);
    act(() => {
      swap().setQuotesResult(OTHER_ROUTE, 'w');
    });
    return warned;
  }

  test('reads the warning of the selected quote entry', () => {
    selectWarned();

    expect(readView(useSwapQuoteStore.use.warning)).toEqual(UNKNOWN_PRICE);
  });

  test('is null when the selected quote entry has an error', () => {
    selectWarned({
      error: new SdkError('UNKNOWN_SLIPPAGE', 'slippage', {
        metadata: { swapIndex: 0 },
      }),
    });

    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
  });

  test('is null once the selected quote is confirmed', () => {
    selectWarned();

    confirm('w', '1990');

    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
  });

  test('is null while the list shows the confirmed quote with its own warning', () => {
    const { data: originalData } = selectWarned();
    const { data, metadata } = createConfirmResult({
      requestId: 'w',
      outputAmount: '1990',
    });
    fakeSdk.addConfirmed({
      data,
      metadata: { ...metadata, warnings: [UNKNOWN_PRICE] },
    });

    act(() => {
      swap().setSelectedQuoteId('w');
    });

    expect(latest(listValues)).toMatchObject([
      {
        data,
        metadata: {
          warnings: [
            UNKNOWN_PRICE,
            { type: 'QUOTE_CONFIRMED', metadata: { originalData } },
          ],
        },
      },
    ]);
    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
  });
});
