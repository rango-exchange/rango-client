/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { AnySdkError, QuoteEntry, QuotesResult } from '@rango-dev/sdk';
import type { Token } from 'rango-sdk';

import { SdkError } from '@rango-dev/sdk';
import BigNumber from 'bignumber.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { useSwapQuoteStore } from '../store/quote';
import {
  createFakeSdk,
  createQuoteEntry,
  createSwap,
  deepFreeze,
} from '../test-utils/fakeSdk';
import { readView } from '../test-utils/readView';
import { renderSwapInput } from '../test-utils/renderSwapInput';
import { QuoteEventTypes } from '../types';
import {
  getBridgeLimitMessages,
  isRequestFailedError,
} from '../utils/sdkErrorsAndWarnings';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('../store/AppStore', async (importOriginal) => {
  const appStore = {
    fetchStatus: 'success',
    slippage: 1,
    customSlippage: null,
    affiliateRef: null,
    affiliatePercent: null,
    affiliateWallets: null,
    connectedWallets: [],
    config: { routing: undefined },
    getLiquiditySources: () => [],
    getDisabledLiquiditySources: () => [],
    excludeLiquiditySources: () => false,
  };
  return {
    ...(await importOriginal<object>()),
    useAppStore: () => appStore,
  };
});

vi.mock('@rango-dev/logging-core', () => ({ warn: vi.fn() }));

const initialState = useSwapQuoteStore.getState();
const fakeSdk = Object.assign(createFakeSdk(), {
  fetchQuotes: vi.fn<() => Promise<QuotesResult>>(),
});
fake.sdk = fakeSdk;

const ROUTE = 'route-1';
const ETH = {
  blockchain: 'ETH',
  symbol: 'ETH',
  address: null,
  usdPrice: 2000,
} as unknown as Token;
const USDT = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
  usdPrice: 1,
} as unknown as Token;
const FROM = { blockchain: 'ETH', symbol: 'ETH', address: null };
const TO = { blockchain: 'ETH', symbol: 'USDT', address: USDT.address };

function store() {
  return useSwapQuoteStore.getState();
}

function selectedRequestId() {
  return readView(useSwapQuoteStore.use.selectedQuote)?.requestId ?? null;
}

function scored(entry: QuoteEntry, score: number): QuoteEntry {
  return {
    ...entry,
    metadata: {
      ...entry.metadata,
      scores: [{ preferenceType: 'SMART', score }],
    },
  };
}

function withError(entry: QuoteEntry, error: AnySdkError): QuoteEntry {
  return { ...entry, metadata: { ...entry.metadata, error } };
}

function serve(entries: QuoteEntry[]) {
  fakeSdk.fetchQuotes.mockImplementation(async () => {
    fakeSdk.addQuotes(ROUTE, entries);
    return deepFreeze({
      data: entries,
      metadata: { traceId: null, routeId: ROUTE },
    });
  });
}

function fail(error: unknown) {
  fakeSdk.fetchQuotes.mockRejectedValue(error);
}

function httpError(status: number) {
  return new SdkError('SERVER_ERROR', 'Server error.', {
    cause: {
      isAxiosError: true,
      code: 'ERR_BAD_RESPONSE',
      message: `Request failed with status code ${status}`,
      response: { status, data: {} },
    },
  });
}

async function run(settled?: Parameters<typeof renderSwapInput>[0]['settled']) {
  return await renderSwapInput({
    fromToken: ETH,
    toToken: USDT,
    inputAmount: '1',
    inputUsdValue: new BigNumber(2000),
    settled,
  });
}

// `fetch` returns nothing, so a throw in its `catch` is an unhandled rejection.
async function catchUnhandledRejection<T>(
  body: (rejections: unknown[]) => Promise<T>
): Promise<T> {
  const rejections: unknown[] = [];
  // Vitest reports every unhandled rejection as an error, so its listeners step aside.
  const others = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  const listener = (reason: unknown) => {
    rejections.push(reason);
  };
  process.on('unhandledRejection', listener);
  try {
    return await body(rejections);
  } finally {
    process.off('unhandledRejection', listener);
    others.forEach((other) => process.on('unhandledRejection', other));
  }
}

beforeEach(() => {
  fakeSdk.clear();
  fakeSdk.fetchQuotes.mockReset();
  useSwapQuoteStore.setState(initialState, true);
});

describe('useSwapInput', () => {
  test('selects the best scored quote, then reports it with the count of cards', async () => {
    serve([
      scored(createQuoteEntry({ requestId: 'b', outputAmount: '1990' }), 1),
      scored(createQuoteEntry({ requestId: 'a', outputAmount: '2000' }), 2),
    ]);

    const { result, steps } = await run();

    expect(fakeSdk.fetchQuotes).toHaveBeenCalledWith(FROM, TO, '1', {
      req: expect.objectContaining({ slippage: '1' }),
      signal: expect.any(AbortSignal),
    });
    expect(steps).toEqual([
      ['resetQuote'],
      ['resetQuote'],
      ['setQuotesResult', ROUTE, 'a'],
      [
        'event',
        QuoteEventTypes.ROUTE_REQUESTED,
        expect.objectContaining({
          routeId: 'a',
          destinationTokenAmount: 2000,
          routeCount: 2,
        }),
      ],
    ]);
    expect(result.current.loading).toBe(false);
    expect(selectedRequestId()).toBe('a');
    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
    expect(store().error).toBeNull();
  });

  test('keeps the list and selection when the selected quote carries a bridge limit', async () => {
    const swap = createSwap({ fromUsdPrice: 2000, toUsdPrice: 1 });
    serve([
      withError(
        scored(createQuoteEntry({ requestId: 'a', swaps: [swap] }), 2),
        new SdkError('BRIDGE_LIMIT', 'limit', {
          metadata: { swap, limit: 'MIN', limitValue: '5', exclusive: false },
        } as never)
      ),
      scored(createQuoteEntry({ requestId: 'b' }), 1),
    ]);

    const { result, steps } = await run();

    expect(steps.map(([kind]) => kind)).toEqual([
      'resetQuote',
      'resetQuote',
      'setQuotesResult',
      'event',
      'error',
    ]);
    expect(result.current.loading).toBe(false);
    const { error } = store();
    if (error?.type !== 'BRIDGE_LIMIT') {
      throw new Error('Expected a stored BRIDGE_LIMIT');
    }
    expect(getBridgeLimitMessages(error.metadata).fromAmountRangeError).toBe(
      'Required: >= 5 ETH'
    );
    expect(selectedRequestId()).toBe('a');
    expect(store().quoteRouteId).toBe(ROUTE);
  });

  test('exposes the unknown slippage error of the selected quote', async () => {
    serve([
      withError(
        createQuoteEntry({ requestId: 'a' }),
        new SdkError('UNKNOWN_SLIPPAGE', 'slippage', {
          metadata: { swapIndex: 0 },
        })
      ),
    ]);

    await run();

    expect(store().error).toMatchObject({
      type: 'UNKNOWN_SLIPPAGE',
      metadata: { swapIndex: 0 },
    });
    expect(selectedRequestId()).toBe('a');
  });

  test('keeps every card and raises the top card error when all entries errored', async () => {
    const slippage = () =>
      new SdkError('UNKNOWN_SLIPPAGE', 'slippage', {
        metadata: { swapIndex: 0 },
      });
    serve([
      withError(scored(createQuoteEntry({ requestId: 'b' }), 1), slippage()),
      withError(scored(createQuoteEntry({ requestId: 'a' }), 2), slippage()),
    ]);

    const { result, steps } = await run();

    expect(steps.map(([kind]) => kind)).toEqual([
      'resetQuote',
      'resetQuote',
      'setQuotesResult',
      'event',
      'error',
    ]);
    expect(result.current.loading).toBe(false);
    expect(steps).not.toContainEqual(
      expect.arrayContaining([QuoteEventTypes.ROUTE_NOT_FOUND])
    );
    expect(selectedRequestId()).toBe('a');
    expect(store().error).toMatchObject({ type: 'UNKNOWN_SLIPPAGE' });
  });

  test('exposes the selected quote warning', async () => {
    const { data, metadata } = createQuoteEntry({ requestId: 'a' });
    serve([
      {
        data,
        metadata: { ...metadata, warnings: [{ type: 'UNKNOWN_PRICE' }] },
      } as unknown as QuoteEntry,
    ]);

    await run();

    expect(readView(useSwapQuoteStore.use.warning)).toEqual({
      type: 'UNKNOWN_PRICE',
    });
    expect(store().error).toBeNull();
  });

  test('reports a route not found and resets the quote when there is no result', async () => {
    fail(
      new SdkError('NO_RESULT', 'No route', {
        metadata: { diagnosisMessage: 'no liquidity' },
      })
    );

    const { result, steps } = await run();

    expect(steps).toEqual([
      ['resetQuote'],
      ['resetQuote'],
      [
        'event',
        QuoteEventTypes.ROUTE_NOT_FOUND,
        {
          sourceChain: 'ETH',
          destinationChain: 'ETH',
          sourceTokenSymbol: 'ETH',
          sourceTokenAddress: null,
          destinationTokenSymbol: 'USDT',
          destinationTokenAddress: USDT.address,
          inputAmountUsd: 2000,
        },
      ],
      ['resetQuote'],
      ['error', expect.any(SdkError)],
    ]);
    expect(result.current.loading).toBe(false);
    expect(store().error).toMatchObject({
      type: 'NO_RESULT',
      metadata: { diagnosisMessage: 'no liquidity' },
    });
    expect(store().quoteRouteId).toBeNull();
  });

  test('reports the http status when the request fails', async () => {
    fail(httpError(500));

    const { steps } = await run();

    expect(steps.slice(0, 4)).toEqual([
      ['resetQuote'],
      ['resetQuote'],
      [
        'event',
        QuoteEventTypes.ROUTE_FETCH_FAILED,
        { sourceChain: 'ETH', destinationChain: 'ETH', errorCode: '500' },
      ],
      ['resetQuote'],
    ]);
    expect(isRequestFailedError(store().error!)).toBe(true);
  });

  test('reports an empty error code when the failure has no http status', async () => {
    fail(new SdkError('REQUEST_FAILED', 'The request failed.'));

    const { steps } = await run();

    expect(steps.slice(0, 3)).toEqual([
      ['resetQuote'],
      ['resetQuote'],
      [
        'event',
        QuoteEventTypes.ROUTE_FETCH_FAILED,
        { sourceChain: 'ETH', destinationChain: 'ETH', errorCode: '' },
      ],
    ]);
  });

  test.each([
    [
      'a REQUEST_FAILED with a body cause',
      new SdkError('REQUEST_FAILED', 'Something went wrong.', {
        cause: {
          error: 'Something went wrong.',
          diagnosisMessages: ['The server could not route this request.'],
        },
      }),
      '',
    ],
    [
      'a BAD_REQUEST with an axios 4xx cause',
      new SdkError('BAD_REQUEST', 'Bad request.', {
        cause: {
          isAxiosError: true,
          code: 'ERR_BAD_REQUEST',
          message: 'Request failed with status code 400',
          response: { status: 400, data: { error: 'Amount too small.' } },
        },
      }),
      '400',
    ],
  ])(
    'reports a failed fetch, not a route not found, on %s',
    async (_, error, errorCode) => {
      fail(error);

      const { steps } = await run();

      expect(steps.slice(0, 4)).toEqual([
        ['resetQuote'],
        ['resetQuote'],
        [
          'event',
          QuoteEventTypes.ROUTE_FETCH_FAILED,
          { sourceChain: 'ETH', destinationChain: 'ETH', errorCode },
        ],
        ['resetQuote'],
      ]);
    }
  );

  test('does nothing when the request is canceled', async () => {
    fail(new SdkError('REQUEST_CANCELED', 'canceled', {}));

    const { result, steps } = await run(
      () => fakeSdk.fetchQuotes.mock.settledResults.length > 0
    );

    expect(steps).toEqual([['resetQuote'], ['resetQuote']]);
    expect(result.current.loading).toBe(true);
    expect(store().error).toBeNull();
  });

  test('throws a plain error and keeps loading on a client paused rejection', async () => {
    const paused = new SdkError('CLIENT_PAUSED', 'Paused.');
    fail(paused);

    const { rejections, result, steps } = await catchUnhandledRejection(
      async (rejections) => ({
        rejections,
        ...(await run(() => rejections.length > 0)),
      })
    );

    expect(rejections).toHaveLength(1);
    const [thrown] = rejections as Error[];
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(SdkError);
    expect(thrown!.message).toBe(
      'quotes and confirm never reject with CLIENT_PAUSED'
    );
    expect(thrown!.cause).toBe(paused);
    expect(steps).not.toContainEqual(expect.arrayContaining(['error']));
    expect(result.current.loading).toBe(true);
  });
});
