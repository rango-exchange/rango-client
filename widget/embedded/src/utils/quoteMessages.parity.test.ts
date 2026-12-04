/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * Parity net for quote errors and warnings, which moved from widget shapes to raw SDK values.
 * Every expected value is user-visible text, an event, a store write, a log tag or a pending swap.
 * Only `legacy` below turns today's raw values into the expected shapes; a migration swaps its bodies and keeps every expectation.
 */
import type { TokenData } from '../components/TokenList/TokenList.types';
import type { QuoteSdkWarning, Wallet } from '../types';
import type {
  AnySdkError,
  QuoteEntry,
  QuoteResult,
  QuotesResult,
  SdkWarning,
} from '@rango-dev/sdk';
import type { Token } from 'rango-sdk';

import { warn } from '@rango-dev/logging-core';
import { calculatePendingSwap } from '@rango-dev/queue-manager-rango-preset';
import { SdkError } from '@rango-dev/sdk';
import BigNumber from 'bignumber.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeInfo } from '../components/NoResult/NoResult.helpers';
import { makeAlerts } from '../components/QuoteWarningsAndErrors/QuoteWarningsAndErrors.helpers';
import { useConfirmSwap } from '../hooks/useConfirmSwap/useConfirmSwap';
import { useSwapQuoteStore } from '../store/quote';
import {
  createFakeSdk,
  createQuoteEntry,
  deepFreeze,
} from '../test-utils/fakeSdk';
import {
  BLOCKCHAINS,
  CONFIRM_RESPONSE,
  CONFIRM_WALLETS,
  ETH,
  swap,
  USDT,
} from '../test-utils/quoteMessageGoldens';
import { readView } from '../test-utils/readView';
import { renderSwapInput } from '../test-utils/renderSwapInput';
import { QuoteEventTypes } from '../types';

import {
  formatOutputAmountChange,
  getQuoteErrorMessage,
  getRecommendedSlippagesByIndex,
  quoteErrorLogTags,
} from './sdkErrorsAndWarnings';

vi.mock('@rango-dev/logging-core', () => ({ warn: vi.fn() }));

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('../store/AppStore', async (importOriginal) => {
  const { BLOCKCHAINS } = await import('../test-utils/quoteMessageGoldens');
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
    excludeLiquiditySources: () => false,
    getDisabledLiquiditySources: () => ['DEX A'],
    blockchains: () => BLOCKCHAINS,
    tokens: () => [{ blockchain: 'ETH', symbol: 'ETH' }],
  };
  return {
    ...(await importOriginal<object>()),
    useAppStore: () => appStore,
  };
});

/*
 * The adapter: the only place that names today's message types and helpers.
 * - shownError / shownWarning: an SDK value to what the widget shows, which is the raw value itself.
 * - storedError / storedWarning: what the store or the confirm result holds, to that same raw value.
 * - errorTags: the log tags of an error.
 * - warningFields: what the widget reads or formats from a warning, with its type as a name.
 */
const legacy = {
  shownError: (error: AnySdkError): AnySdkError => error,
  storedError: (stored: unknown): AnySdkError => {
    if (!(stored instanceof SdkError)) {
      throw new Error('Expected a stored SdkError');
    }
    return stored;
  },
  errorTags: (error: AnySdkError) => quoteErrorLogTags(error),
  shownWarning: (warning: QuoteSdkWarning): QuoteSdkWarning => warning,
  storedWarning: (stored: unknown) => stored as QuoteSdkWarning | null,
  warningFields: (warning: QuoteSdkWarning) => {
    const { type } = warning;
    switch (warning.type) {
      case 'HIGH_VALUE_LOSS': {
        const { inputUsdValue, outputUsdValue, totalFee, ...rest } =
          warning.metadata;
        return {
          type,
          ...rest,
          inputUsdValue: String(inputUsdValue),
          outputUsdValue: String(outputUsdValue),
          totalFee: String(totalFee),
        };
      }
      case 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE':
        return { type, ...formatOutputAmountChange(warning.metadata) };
      case 'INSUFFICIENT_SLIPPAGE':
        return {
          type,
          recommendedSlippages: getRecommendedSlippagesByIndex(
            warning.metadata
          ),
          minRequiredSlippage: warning.metadata.minRequiredSlippage,
        };
      case 'HIGH_SLIPPAGE':
        return { type, slippage: warning.metadata.slippage };
      case 'UNKNOWN_PRICE':
        return { type };
      default:
        throw new Error(`Unexpected warning type ${String(type)}`);
    }
  },
};

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function errorOutcome(error: AnySdkError) {
  return {
    message: getQuoteErrorMessage(error),
    tags: legacy.errorTags(error),
  };
}

function warningOutcome(warning: QuoteSdkWarning | null | undefined) {
  return warning && plain(legacy.warningFields(warning));
}

/* Fixtures: the SDK errors of `sdkErrorsAndWarnings.test.ts`. */

const httpCause = (status?: number, code?: string, data?: unknown) => ({
  isAxiosError: true,
  code,
  message: 'Request failed with status code 503',
  response: status === undefined ? undefined : { status, data },
});

const LIMITED_SWAP = swap({ fromAmountMinValue: '1.5' });

type Outcome = { message: string; tags: Record<string, unknown> };
type ErrorCase = {
  name: string;
  error: () => AnySdkError;
  // What both the quotes request and confirm make of it.
  outcome: Outcome;
  // What the quotes request emits and resets; null when it emits nothing.
  quotesEvent: 'ROUTE_NOT_FOUND' | 'ROUTE_FETCH_FAILED' | null;
  errorCode?: string;
  // Which component formats it: NoResult (makeInfo), the alert (makeAlerts) or none.
  shownBy: 'noResult' | 'alert' | null;
};

const GENERIC = 'Failed Network, Please retry your swap.';
const INVALID_INPUT_MESSAGE =
  "This request couldn't be processed. Please check your swap details and try again.";
const BRIDGE_LIMIT_TAGS = {
  type: 'BRIDGE_LIMIT',
  swap: LIMITED_SWAP,
  fromAmountRangeError: 'Required: >= 1.5 ETH',
  recommendation: 'Bridge Limit Error: Please increase your amount.',
};
const UNKNOWN_SLIPPAGE_MESSAGE =
  "The slippage couldn't be calculated at the moment. Refreshing the route may fix the problem";
const SLIPPAGE_TAGS = { type: 'UNKNOWN_SLIPPAGE', swapIndex: 2 };
const canceled: Outcome = { message: '', tags: { type: 'REQUEST_CANCELED' } };

/*
 * The error cases whose outcome deliberately changed: when errors became classified by SDK type only (D39),
 * and when an unknown slippage (D40) and an invalid input (D42) got their own messages and log types.
 * Each names an `ERROR_CASES` entry, which takes its outcome from here.
 */
const failedWithSdkType = (sdkType: string): Outcome => ({
  message: GENERIC,
  tags: { type: 'REQUEST_FAILED', sdkType },
});

const ACCEPTED_DELTAS: { name: string; reason: string; outcome: Outcome }[] = [
  {
    name: 'an axios cancel cause',
    reason:
      'only an SDK REQUEST_CANCELED is a cancel; this is a failed request',
    outcome: failedWithSdkType('REQUEST_FAILED'),
  },
  {
    name: 'an axios 4xx cause',
    reason: 'a 4xx is a failed request, not no route, with no server text',
    outcome: failedWithSdkType('BAD_REQUEST'),
  },
  {
    name: 'an axios 5xx cause',
    reason: 'a failed request shows the generic text, not the axios message',
    outcome: failedWithSdkType('SERVER_ERROR'),
  },
  {
    name: 'a body cause with diagnosis messages',
    reason: 'a body error is a failed request in both flows, without its text',
    outcome: failedWithSdkType('REQUEST_FAILED'),
  },
  {
    name: 'a body cause with an error',
    reason: 'a body error is a failed request in both flows, without its text',
    outcome: failedWithSdkType('REQUEST_FAILED'),
  },
  {
    name: 'a body cause without an error',
    reason:
      'the confirm fallback text is gone; a body error is a failed request',
    outcome: failedWithSdkType('REQUEST_FAILED'),
  },
  {
    name: 'a body cause with an empty error',
    reason:
      'the confirm fallback text is gone; a body error is a failed request',
    outcome: failedWithSdkType('REQUEST_FAILED'),
  },
  {
    name: 'an http-family error with neither cause',
    reason: 'http-family log tags gain the sdk type',
    outcome: failedWithSdkType('TOO_MANY_REQUESTS'),
  },
  {
    name: 'NO_RESULT',
    reason:
      'confirm keeps the diagnosis too; the SDK never gives confirm one, so nothing visible changes',
    outcome: {
      message: 'No route found.',
      tags: { type: 'NO_RESULT', diagnosisMessage: 'No route found.' },
    },
  },
  {
    name: 'UNKNOWN_SLIPPAGE',
    reason:
      'the SDK gives no recommended slippage, so it shows its own message and logs its SDK type and swap',
    outcome: { message: UNKNOWN_SLIPPAGE_MESSAGE, tags: SLIPPAGE_TAGS },
  },
  {
    name: 'INVALID_INPUT',
    reason:
      'the SDK rejected the input, so it has its own message, is not a failed request, and logs its SDK type',
    outcome: {
      message: INVALID_INPUT_MESSAGE,
      tags: { type: 'INVALID_INPUT' },
    },
  },
];

const delta = (name: string) => {
  const { outcome } = ACCEPTED_DELTAS.find((d) => d.name === name)!;
  return { name, outcome };
};

const ERROR_CASES: ErrorCase[] = [
  {
    name: 'a canceled sdk error',
    error: () => new SdkError('REQUEST_CANCELED', 'The request was canceled.'),
    outcome: canceled,
    quotesEvent: null,
    shownBy: null,
  },
  {
    ...delta('an axios cancel cause'),
    error: () =>
      new SdkError('REQUEST_FAILED', 'The request failed.', {
        cause: httpCause(undefined, 'ERR_CANCELED'),
      }),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '',
    shownBy: 'noResult',
  },
  {
    ...delta('an axios 4xx cause'),
    error: () =>
      new SdkError('BAD_REQUEST', 'Bad request.', {
        cause: httpCause(400, 'ERR_BAD_REQUEST', {
          error: 'Amount too small.',
        }),
      }),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '400',
    shownBy: 'noResult',
  },
  {
    ...delta('an axios 5xx cause'),
    error: () =>
      new SdkError('SERVER_ERROR', 'Server error.', {
        cause: httpCause(503, 'ERR_BAD_RESPONSE'),
      }),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '503',
    shownBy: 'noResult',
  },
  {
    ...delta('a body cause with diagnosis messages'),
    error: () =>
      new SdkError('REQUEST_FAILED', 'Something went wrong.', {
        cause: {
          error: 'Something went wrong.',
          diagnosisMessages: ['No route.', 'Other.'],
        },
      }),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '',
    shownBy: 'noResult',
  },
  {
    ...delta('a body cause with an error'),
    error: () =>
      new SdkError('REQUEST_FAILED', 'Route expired.', {
        cause: { ok: false, error: 'Route expired.' },
      }),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '',
    shownBy: 'noResult',
  },
  ...[
    ['without an error', { ok: false }],
    ['with an empty error', { ok: false, error: '' }],
  ].map(
    ([label, cause]): ErrorCase => ({
      ...delta(`a body cause ${label}`),
      error: () =>
        new SdkError('REQUEST_FAILED', 'The confirm request failed.', {
          cause,
        }),
      quotesEvent: 'ROUTE_FETCH_FAILED',
      errorCode: '',
      shownBy: 'noResult',
    })
  ),
  {
    ...delta('an http-family error with neither cause'),
    error: () => new SdkError('TOO_MANY_REQUESTS', 'Slow down.'),
    quotesEvent: 'ROUTE_FETCH_FAILED',
    errorCode: '',
    shownBy: 'noResult',
  },
  {
    ...delta('NO_RESULT'),
    error: () =>
      new SdkError('NO_RESULT', 'No result.', {
        metadata: { diagnosisMessage: 'No route found.' },
      }),
    quotesEvent: 'ROUTE_NOT_FOUND',
    shownBy: 'noResult',
  },
  {
    name: 'BRIDGE_LIMIT',
    error: () =>
      new SdkError('BRIDGE_LIMIT', 'Out of range.', {
        metadata: {
          swap: LIMITED_SWAP,
          limit: 'MIN',
          limitValue: '1.5',
          exclusive: false,
        },
      }),
    outcome: { message: '', tags: BRIDGE_LIMIT_TAGS },
    quotesEvent: null,
    shownBy: 'alert',
  },
  {
    ...delta('UNKNOWN_SLIPPAGE'),
    error: () =>
      new SdkError('UNKNOWN_SLIPPAGE', 'Unknown slippage.', {
        metadata: { swapIndex: 2 },
      }),
    quotesEvent: null,
    shownBy: 'alert',
  },
  {
    ...delta('INVALID_INPUT'),
    error: () =>
      new SdkError('INVALID_INPUT', 'Bad amount.', {
        metadata: { field: 'amount', reason: 'NOT_POSITIVE' },
      }),
    quotesEvent: null,
    shownBy: null,
  },
];

const isCanceled = (c: ErrorCase) => c.outcome.tags.type === 'REQUEST_CANCELED';

/* Fixtures: the SDK warnings of `sdkErrorsAndWarnings.test.ts`. */

const WARNINGS = {
  highValueLoss: {
    type: 'HIGH_VALUE_LOSS',
    message: '',
    metadata: {
      inputUsdValue: 3000,
      outputUsdValue: 2000,
      priceImpact: -33.3,
      totalFee: 5,
      warningLevel: 'high',
    },
  },
  excessive: {
    type: 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
    message: '',
    metadata: { usdValueChange: -120, percentageChange: -4 },
  },
  unknownPrice: { type: 'UNKNOWN_PRICE', message: '' },
  insufficientSlippage: {
    type: 'INSUFFICIENT_SLIPPAGE',
    message: '',
    metadata: {
      recommendedSlippages: [
        { swapIndex: 0, slippage: '3' },
        { swapIndex: 2, slippage: '2' },
      ],
      minRequiredSlippage: '3',
    },
  },
  highSlippage: {
    type: 'HIGH_SLIPPAGE',
    message: '',
    metadata: { slippage: '10' },
  },
} satisfies Record<string, SdkWarning>;

type WarningName = keyof typeof WARNINGS;

/*
 * The warning field that deliberately changed: a high value loss shows the SDK's `metadata.totalFee`.
 * It was the widget's own valuation of the quote's fees: 6 for one swap, and 12 for the two confirmed ones.
 */
const HIGH_VALUE_LOSS_FEE_DELTA = { totalFee: '5' };

// The stored warning of each fixture; quotes and confirm give the same one.
const WARNING_FIELDS: Record<WarningName, unknown> = {
  highValueLoss: {
    type: 'HIGH_VALUE_LOSS',
    inputUsdValue: '3000',
    outputUsdValue: '2000',
    priceImpact: -33.3,
    warningLevel: 'high',
    ...HIGH_VALUE_LOSS_FEE_DELTA,
  },
  excessive: {
    type: 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
    usdValueChange: '-120',
    percentageChange: '-4',
  },
  unknownPrice: { type: 'UNKNOWN_PRICE' },
  insufficientSlippage: {
    type: 'INSUFFICIENT_SLIPPAGE',
    recommendedSlippages: { 0: '3', 2: '2' },
    minRequiredSlippage: '3',
  },
  highSlippage: { type: 'HIGH_SLIPPAGE', slippage: '10' },
};

const WARNING_NAMES = Object.keys(WARNINGS) as WarningName[];

beforeEach(() => {
  vi.mocked(warn).mockClear();
});

describe('useSwapInput parity', () => {
  const ROUTE = 'route-1';
  const SWAPS = [swap()];
  const FROM = { ...ETH, usdPrice: 3000 } as unknown as Token;
  const TO = { ...USDT, usdPrice: 1 } as unknown as Token;
  const LOG_TAGS = { requestBody: expect.objectContaining({ amount: '1' }) };
  // The mount effect and `fetch` each reset the quote before the request.
  const RESETS = [['resetQuote'], ['resetQuote']];
  const ROUTE_REQUESTED = [
    'event',
    QuoteEventTypes.ROUTE_REQUESTED,
    {
      routeId: 'a',
      sourceChain: 'ETH',
      destinationChain: 'ETH',
      sourceTokenSymbol: 'ETH',
      sourceTokenAddress: null,
      destinationTokenSymbol: 'USDT',
      destinationTokenAddress: USDT.address,
      sourceTokenAmount: 1,
      destinationTokenAmount: 2990,
      inputAmountUsd: 3000,
      outputAmountUsd: 2990,
      routeCount: 1,
    },
  ];

  const quotesSdk = Object.assign(createFakeSdk(), {
    fetchQuotes: vi.fn<() => Promise<QuotesResult>>(),
  });
  const initialQuoteState = useSwapQuoteStore.getState();
  let previousSdk: unknown = null;

  beforeEach(() => {
    previousSdk = fake.sdk;
    fake.sdk = quotesSdk;
    quotesSdk.clear();
    quotesSdk.fetchQuotes.mockReset();
    useSwapQuoteStore.setState(initialQuoteState, true);
  });
  afterEach(() => {
    fake.sdk = previousSdk;
  });

  // The warning the store derives for the selected quote, as its fields.
  function derivedWarning() {
    return warningOutcome(
      legacy.storedWarning(readView(useSwapQuoteStore.use.warning))
    );
  }

  function entry(extra: Partial<QuoteEntry['metadata']> = {}): QuoteEntry {
    const { data, metadata } = createQuoteEntry({
      requestId: 'a',
      outputAmount: '2990',
      swaps: SWAPS,
    });
    return { data, metadata: { ...metadata, ...extra } };
  }

  function served(entries: QuoteEntry[]) {
    return async () => {
      quotesSdk.addQuotes(ROUTE, entries);
      return deepFreeze({
        data: entries,
        metadata: { traceId: null, routeId: ROUTE },
      });
    };
  }

  /*
   * Each store write is recorded as its outcome: error text and tags.
   * A canceled request never stops loading, so it settles once the SDK call does.
   */
  async function run(
    fetchQuotes: () => Promise<QuotesResult>,
    { canceled = false } = {}
  ) {
    quotesSdk.fetchQuotes.mockImplementation(fetchQuotes);
    const { result, steps } = await renderSwapInput({
      fromToken: FROM,
      toToken: TO,
      inputAmount: '1',
      inputUsdValue: new BigNumber(3000),
      updateStep: (key, value) => [
        key,
        key === 'error'
          ? value && errorOutcome(legacy.storedError(value))
          : value,
      ],
      settled: canceled
        ? () => quotesSdk.fetchQuotes.mock.settledResults.length > 0
        : undefined,
    });
    expect(result.current.loading).toBe(canceled);
    return steps;
  }

  function errorEvent(c: ErrorCase): unknown[][] {
    if (c.quotesEvent === 'ROUTE_NOT_FOUND') {
      return [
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
            inputAmountUsd: 3000,
          },
        ],
        ['resetQuote'],
      ];
    }
    if (c.quotesEvent === 'ROUTE_FETCH_FAILED') {
      return [
        [
          'event',
          QuoteEventTypes.ROUTE_FETCH_FAILED,
          {
            sourceChain: 'ETH',
            destinationChain: 'ETH',
            errorCode: c.errorCode,
          },
        ],
        ['resetQuote'],
      ];
    }
    return [];
  }

  it.each(ERROR_CASES.filter((c) => !isCanceled(c)))(
    'emits, resets, stores, stops loading and logs a thrown $name',
    async (c) => {
      const steps = await run(async () => Promise.reject(c.error()));

      expect(steps).toEqual([
        ...RESETS,
        ...errorEvent(c),
        ['error', c.outcome],
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(new Error('quote error'), {
        tags: { ...c.outcome.tags, ...LOG_TAGS },
      });
    }
  );

  it.each(ERROR_CASES.filter(isCanceled))(
    'does nothing on a thrown $name',
    async (c) => {
      const steps = await run(async () => Promise.reject(c.error()), {
        canceled: true,
      });

      expect(steps).toEqual(RESETS);
      expect(warn).not.toHaveBeenCalled();
    }
  );

  it.each(
    ERROR_CASES.filter(
      (c) => c.name === 'BRIDGE_LIMIT' || c.name === 'UNKNOWN_SLIPPAGE'
    )
  )(
    'reports the route, then stores and logs the $name of the selected entry',
    async (c) => {
      const steps = await run(served([entry({ error: c.error() })]));

      expect(steps).toEqual([
        ...RESETS,
        ['setQuotesResult', ROUTE, 'a'],
        ROUTE_REQUESTED,
        ['error', c.outcome],
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(new Error('quote error'), {
        tags: { ...c.outcome.tags, ...LOG_TAGS },
      });
    }
  );

  it.each(WARNING_NAMES)(
    'derives the %s warning of the selected entry',
    async (name) => {
      const steps = await run(served([entry({ warnings: [WARNINGS[name]] })]));

      expect(steps).toEqual([
        ...RESETS,
        ['setQuotesResult', ROUTE, 'a'],
        ROUTE_REQUESTED,
      ]);
      expect(derivedWarning()).toEqual(WARNING_FIELDS[name]);
      expect(warn).not.toHaveBeenCalled();
    }
  );

  it('drops a no result entry error and derives the entry warning', async () => {
    const steps = await run(
      served([
        entry({
          error: new SdkError('NO_RESULT', 'No swaps.', { metadata: {} }),
          warnings: [WARNINGS.unknownPrice],
        }),
      ])
    );

    expect(steps).toEqual([
      ...RESETS,
      ['setQuotesResult', ROUTE, 'a'],
      ROUTE_REQUESTED,
    ]);
    expect(derivedWarning()).toEqual({ type: 'UNKNOWN_PRICE' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('derives no warning when there is no quote', async () => {
    const steps = await run(served([]));

    expect(steps).toEqual([...RESETS, ['setQuotesResult', ROUTE, null]]);
    expect(derivedWarning()).toBeNull();
  });
});

describe('useConfirmSwap parity', () => {
  type LegacyResult = NonNullable<typeof CONFIRM_RESPONSE.result>;
  const TOKENS = [{ blockchain: 'ETH', symbol: 'ETH' }] as unknown as Token[];
  const fakeSdk = Object.assign(createFakeSdk(), {
    confirm: vi.fn<() => Promise<QuoteResult>>(),
  });
  fake.sdk = fakeSdk;
  const initialState = useSwapQuoteStore.getState();
  let steps: unknown[] = [];
  const [ETH_WALLET, BSC_WALLET] = CONFIRM_WALLETS as [Wallet, Wallet];
  const REQUEST_BODY = {
    requestId: 'confirm',
    selectedWallets: {
      BSC: { address: BSC_WALLET.address, walletId: 'metamask' },
      ETH: { address: ETH_WALLET.address, walletId: 'metamask' },
    },
  };

  function confirmResult(warnings: SdkWarning[]): QuoteResult {
    const legacyResult = structuredClone(CONFIRM_RESPONSE.result!);
    const { resultType, swaps } = legacyResult.result!;
    return deepFreeze({
      data: { requestAmount: legacyResult.requestAmount, resultType, swaps },
      metadata: { requestId: legacyResult.requestId, traceId: null, warnings },
    });
  }

  function legacyPendingSwap(legacyResult: LegacyResult) {
    return calculatePendingSwap({
      inputAmount: '1',
      bestRoute: legacyResult,
      wallets: {
        ETH: { address: ETH_WALLET.address, walletType: 'metamask' },
        BSC: { address: BSC_WALLET.address, walletType: 'metamask' },
      },
      settings: { slippage: '1', disabledSwappersGroups: ['DEX A'] },
      validateBalanceOrFee: true,
      meta: { blockchains: BLOCKCHAINS, tokens: TOKENS },
      swapMode: 'swap',
    });
  }

  // The pending swap stamps its creation time; a retryable error is retried after a delay.
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout'],
      now: 1_700_000_000_000,
    });
    fakeSdk.clear();
    fakeSdk.confirm.mockReset();
    useSwapQuoteStore.setState(initialState, true);
    useSwapQuoteStore.getState().setInputAmount('1');
    steps = [];
    const { setSelectedQuoteId, resetAlerts } = useSwapQuoteStore.getState();
    useSwapQuoteStore.setState({
      fromToken: TOKENS[0] as TokenData,
      toToken: TOKENS[0] as TokenData,
      selectedQuoteId: 'confirm',
      setSelectedQuoteId: (selectedQuoteId) => {
        steps.push(['setSelectedQuoteId', selectedQuoteId]);
        setSelectedQuoteId(selectedQuoteId);
      },
      resetAlerts: () => {
        steps.push(['resetAlerts']);
        resetAlerts();
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function run(fetchConfirm: () => Promise<QuoteResult>) {
    fakeSdk.confirm.mockImplementation(async () => {
      const confirmed = await fetchConfirm();
      fakeSdk.addConfirmed(confirmed);
      return confirmed;
    });
    const { fetch } = readView(useConfirmSwap);
    const pending = fetch({
      selectedWallets: [{ ...BSC_WALLET }, { ...ETH_WALLET }],
      customDestination: null,
    });
    await vi.runAllTimersAsync();
    const result = await pending;
    return { result, steps };
  }

  it.each(ERROR_CASES)(
    'returns the error of a thrown $name with no swap and logs it unless canceled',
    async (c) => {
      const { result, steps } = await run(async () =>
        Promise.reject(c.error())
      );

      expect({
        ...result,
        error: result.error && errorOutcome(legacy.storedError(result.error)),
      }).toEqual({ swap: null, error: c.outcome, warnings: null });
      expect(steps).toEqual([]);
      if (isCanceled(c)) {
        expect(warn).not.toHaveBeenCalled();
      } else {
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(new Error('confirm swap error'), {
          tags: {
            ...c.outcome.tags,
            initialQuote: null,
            requestBody: REQUEST_BODY,
          },
        });
      }
    }
  );

  it.each(WARNING_NAMES)(
    'returns the %s quote warning with the legacy pending swap',
    async (name) => {
      const { result, steps } = await run(async () =>
        confirmResult([WARNINGS[name]])
      );

      expect(result.error).toBeNull();
      expect(
        warningOutcome(legacy.storedWarning(result.warnings?.quote))
      ).toEqual(WARNING_FIELDS[name]);
      expect(result.warnings?.balance).toBeNull();
      expect(result.swap).toEqual(
        legacyPendingSwap(structuredClone(CONFIRM_RESPONSE.result!))
      );
      expect(steps).toEqual([
        ['setSelectedQuoteId', 'confirm'],
        ['resetAlerts'],
      ]);
      expect(warn).not.toHaveBeenCalled();
    }
  );
});

describe('getQuoteErrorMessage parity', () => {
  it.each(ERROR_CASES)('formats $name', (c) => {
    expect(errorOutcome(legacy.shownError(c.error()))).toEqual(c.outcome);
  });

  it('names only error cases that exist, once each', () => {
    const names = ACCEPTED_DELTAS.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(ERROR_CASES.map((c) => c.name)).toEqual(
      expect.arrayContaining(names)
    );
  });
});

describe('makeAlerts parity', () => {
  it.each([
    [
      'BRIDGE_LIMIT',
      {
        alertType: 'error',
        title: 'Bridge Limit Error: Please increase your amount.',
        action: null,
        actionButtonTitle: null,
      },
    ],
    [
      'UNKNOWN_SLIPPAGE',
      {
        alertType: 'error',
        title: UNKNOWN_SLIPPAGE_MESSAGE,
        action: null,
        actionButtonTitle: null,
      },
    ],
  ])('alerts on a %s error, over any warning', (name, expected) => {
    const c = ERROR_CASES.find((c) => c.name === name)!;
    const error = legacy.shownError(c.error());

    expect(makeAlerts(null, error)).toEqual(expected);
    expect(
      makeAlerts(legacy.shownWarning(WARNINGS.highSlippage), error)
    ).toEqual(expected);
  });

  it('alerts on a max bridge limit with the decrease advice', () => {
    const error = legacy.shownError(
      new SdkError('BRIDGE_LIMIT', 'Out of range.', {
        metadata: {
          swap: swap(),
          limit: 'MAX',
          limitValue: '1',
          exclusive: true,
        },
      })
    );

    expect(makeAlerts(null, error)).toEqual({
      alertType: 'error',
      title: 'Bridge Limit Error: Please decrease your amount.',
      action: null,
      actionButtonTitle: null,
    });
  });

  it.each([
    [
      'highValueLoss',
      {
        alertType: 'error',
        title: 'Price impact is too high!',
        action: 'show-info',
        actionButtonTitle: null,
      },
    ],
    [
      'excessive',
      {
        alertType: 'warning',
        title: 'Output amount changed by -4% ($-120).',
        action: null,
        actionButtonTitle: null,
      },
    ],
    [
      'unknownPrice',
      {
        alertType: 'warning',
        title: 'USD Price Unknown, Cannot calculate Price Impact.',
        action: null,
        actionButtonTitle: null,
      },
    ],
    [
      'insufficientSlippage',
      {
        alertType: 'warning',
        title:
          'We recommend you to increase slippage to at least 3 for this route.',
        action: 'change-slippage',
        actionButtonTitle: 'Increase',
      },
    ],
    [
      'highSlippage',
      {
        alertType: 'warning',
        title: 'Caution, your slippage is high.',
        action: 'change-settings',
        actionButtonTitle: null,
      },
    ],
  ] as const)('alerts on a %s warning', (name, expected) => {
    expect(makeAlerts(legacy.shownWarning(WARNINGS[name]), null)).toEqual(
      expected
    );
  });

  it('alerts on a high value loss of a low impact as a warning', () => {
    const lowImpact = {
      ...WARNINGS.highValueLoss,
      metadata: { ...WARNINGS.highValueLoss.metadata, priceImpact: -1 },
    } satisfies SdkWarning;

    expect(makeAlerts(legacy.shownWarning(lowImpact), null)).toEqual({
      alertType: 'warning',
      title: 'Price impact is too high!',
      action: 'show-info',
      actionButtonTitle: null,
    });
  });

  it('has no alert without an error or a warning', () => {
    expect(makeAlerts(null, null)).toBeNull();
  });

  it.each(ERROR_CASES.filter((c) => c.shownBy !== 'alert'))(
    'alerts on the warning, not on a $name error',
    (c) => {
      const error = legacy.shownError(c.error());
      const raw = legacy.shownWarning(WARNINGS.highSlippage);

      expect(makeAlerts(null, error)).toBeNull();
      expect(makeAlerts(raw, error)).toEqual(makeAlerts(raw, null));
    }
  );

  it('throws on a warning type it does not know', () => {
    const forged = {
      type: 'FORGED',
      message: '',
      metadata: {},
    } as unknown as QuoteSdkWarning;
    expect(() => makeAlerts(forged, null)).toThrow(
      'Unexpected warning type FORGED'
    );
  });
});

describe('makeInfo parity', () => {
  function info(c: ErrorCase, disabledLiquiditySources: string[]) {
    const toggle = vi.fn();
    const refetch = vi.fn();
    const result = makeInfo(
      legacy.shownError(c.error()),
      disabledLiquiditySources,
      toggle,
      refetch
    );
    result.alert?.action?.onClick();
    return {
      alert: result.alert && {
        ...result.alert,
        action: result.alert.action?.title ?? null,
      },
      description: result.description,
      toggled: toggle.mock.calls,
      refetched: refetch.mock.calls.length,
    };
  }

  const retry = {
    alert: { type: 'warning', text: GENERIC, action: 'Retry' },
    description: '',
    toggled: [],
    refetched: 1,
  };
  const reset = {
    alert: {
      type: 'warning',
      text: 'Please reset your liquidity sources.',
      action: 'Reset',
    },
    description:
      'You have limited the liquidity sources and this might result in Rango finding no routes. Please consider resetting your liquidity sources.',
    toggled: [[true]],
    refetched: 0,
  };
  const diagnosis = (text: string) => ({
    alert: { type: 'error', text, action: null },
    description: '',
    toggled: [],
    refetched: 0,
  });

  const EXPECTED: Record<string, unknown> = {
    'an axios cancel cause': retry,
    'an axios 4xx cause': retry,
    'an axios 5xx cause': retry,
    'a body cause with diagnosis messages': retry,
    'a body cause with an error': retry,
    'a body cause without an error': retry,
    'a body cause with an empty error': retry,
    'an http-family error with neither cause': retry,
    NO_RESULT: diagnosis('No route found.'),
  };

  const shown = ERROR_CASES.filter((c) => c.shownBy === 'noResult');

  it('covers every error the no result view shows', () => {
    expect(shown.map((c) => c.name).sort()).toEqual(
      Object.keys(EXPECTED).sort()
    );
  });

  it.each(shown)('informs on $name', (c) => {
    expect(info(c, [])).toEqual(EXPECTED[c.name]);
  });

  it.each(shown)('informs on $name with limited liquidity sources', (c) => {
    const expected = c.name === 'NO_RESULT' ? reset : EXPECTED[c.name];
    expect(info(c, ['DEX A'])).toEqual(expected);
  });
});
