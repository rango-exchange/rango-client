import type {
  AnySdkError,
  ExecutionTransaction,
  HistoryItem,
  QuoteEntry,
  QuoteResult,
  QuotesResult,
  Route,
  SelectedWallets,
} from '@rango-dev/sdk';
import type { SwapResult } from 'rango-sdk';

import { SdkError } from '@rango-dev/sdk';

import { withOutputAmount } from './quoteMessageGoldens';

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
  }
  return value;
}

// `structuredClone` would turn an `SdkError` into a plain `Error`.
function cloneEntry({ data, metadata }: QuoteEntry): QuoteEntry {
  const { error, ...rest } = metadata;
  const clone = structuredClone({ data, metadata: rest });
  if (!error) {
    return clone;
  }
  const { type, message, cause } = error;
  const options = { metadata: structuredClone(error.metadata), cause };
  return {
    data: clone.data,
    metadata: {
      ...clone.metadata,
      error: new SdkError(type, message, options) as AnySdkError,
    },
  };
}

/*
 * A stand-in for the shared `sdk()` client, for `vi.mock` of the http service.
 * As in the real client, `quotes` with one argument is a cache read that returns new objects and throws on a miss.
 * Any other call goes to `fetchQuotes`, which a test replaces with a mock.
 */
export function createFakeSdk() {
  const routes = new Map<string, QuoteEntry[]>();
  const confirmed = new Map<string, QuoteResult>();

  // A confirm replaces the quote and drops its error; `originalData` stays the first fetch's.
  function toCurrentEntry(entry: QuoteEntry): QuoteEntry {
    const { requestId, scores, tags } = entry.metadata;
    const result = confirmed.get(requestId);
    if (!result) {
      return entry;
    }
    return {
      data: result.data,
      metadata: {
        requestId,
        warnings: [
          ...result.metadata.warnings,
          {
            type: 'QUOTE_CONFIRMED',
            message: '',
            metadata: { originalData: entry.data },
          },
        ],
        scores,
        tags,
      },
    };
  }

  const client = {
    quotes(...args: unknown[]): QuotesResult | Promise<QuotesResult> {
      return args.length === 1
        ? client.readQuotes(args[0] as string)
        : client.fetchQuotes(...args);
    },
    async fetchQuotes(..._args: unknown[]): Promise<QuotesResult> {
      throw new Error('fetchQuotes is not mocked');
    },
    readQuotes(routeId: string): QuotesResult {
      const entries = routes.get(routeId);
      if (!entries) {
        throw new SdkError('INVALID_INPUT', 'The route is not cached.', {
          metadata: { field: 'routeId', reason: 'NOT_FOUND' },
        });
      }
      return deepFreeze({
        data: entries.map((entry) => cloneEntry(toCurrentEntry(entry))),
        metadata: { traceId: null, routeId },
      });
    },
    addQuotes(routeId: string, entries: QuoteEntry[]) {
      // Fetching a quote again makes it unconfirmed.
      entries.forEach(({ metadata }) => confirmed.delete(metadata.requestId));
      routes.set(routeId, deepFreeze(entries));
    },
    addConfirmed(result: QuoteResult) {
      confirmed.set(result.metadata.requestId, deepFreeze(result));
    },
    clear() {
      routes.clear();
      confirmed.clear();
    },
  };
  return client;
}

export type FakeSdk = ReturnType<typeof createFakeSdk>;

type SwapParams = { fromUsdPrice?: number; toUsdPrice?: number };

export function createSwap(params: SwapParams = {}): SwapResult {
  return {
    swapperId: 'SwapperA',
    from: {
      blockchain: 'ETH',
      symbol: 'ETH',
      address: null,
      usdPrice: params.fromUsdPrice ?? null,
    },
    to: {
      blockchain: 'ETH',
      symbol: 'USDT',
      address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      usdPrice: params.toUsdPrice ?? null,
    },
  } as unknown as SwapResult;
}

type QuoteParams = {
  requestId: string;
  requestAmount?: string;
  outputAmount?: string;
  swaps?: SwapResult[];
};

export function createQuoteEntry(params: QuoteParams): QuoteEntry {
  const swaps = params.swaps ?? [
    createSwap({ fromUsdPrice: 2000, toUsdPrice: 1 }),
  ];
  return {
    data: {
      requestAmount: params.requestAmount ?? '1',
      resultType: 'OK',
      swaps: withOutputAmount(swaps, params.outputAmount ?? '2000'),
    },
    metadata: {
      requestId: params.requestId,
      warnings: [],
      scores: [],
      tags: [{ label: 'Recommended', value: 'RECOMMENDED' }],
    },
  } as unknown as QuoteEntry;
}

export function createConfirmResult(params: QuoteParams): QuoteResult {
  const { data, metadata } = createQuoteEntry(params);
  return {
    data,
    metadata: { requestId: metadata.requestId, traceId: null, warnings: [] },
  };
}

type TransactionParams = {
  step: number;
  type: ExecutionTransaction['data']['type'];
  status?: ExecutionTransaction['execution']['status'];
  outputAmount?: string;
};

/** A stored transaction entry: a step's main `tx` or one of its prerequisites, with only what a test reads. */
export function createTransaction(
  params: TransactionParams
): ExecutionTransaction {
  const { step, type, status = 'not_started', outputAmount } = params;
  return {
    data: { type, value: {} } as ExecutionTransaction['data'],
    step,
    execution: {
      status,
      result: {
        walletResult: null,
        checkResult:
          outputAmount === undefined
            ? null
            : { outputAmount, explorerUrl: [], diagnosisUrl: null },
      },
    },
  };
}

type HistoryItemParams = QuoteParams & {
  selectedWallets?: SelectedWallets;
  transactions?: HistoryItem['_storage']['transactions'];
  status?: HistoryItem['_queue']['status'];
  createdAt?: number;
};

/** A stored execution as `history` and the events return it, its confirmed quote built like `createQuoteEntry`'s. */
export function createHistoryItem(params: HistoryItemParams): HistoryItem {
  const { data } = createQuoteEntry(params);
  const { requestAmount, swaps, outputAmount } = data as unknown as {
    requestAmount: string;
    swaps: SwapResult[];
    outputAmount: string | null;
  };
  const route = {
    requestId: params.requestId,
    resultType: 'OK',
    result: { requestAmount, outputAmount, swaps, resultType: 'OK' },
    validationStatus: null,
    walletNotSupportingFromBlockchain: false,
    missingBlockchains: [],
    selectedWallets: params.selectedWallets ?? {},
    slippage: '1',
  } as unknown as Route;
  return {
    _storage: {
      data: route,
      options: {
        transactionOptions: {
          slippage: '1',
          validations: { balance: true, fee: true },
        },
        swapMode: 'swap',
      },
      transactions: params.transactions ?? {},
      finishedSwapSteps: 0,
      failure: null,
      finishedAt: null,
    },
    _queue: {
      id: params.requestId,
      createdAt: params.createdAt ?? 0,
      status: params.status ?? 'RUNNING',
      blocked: null,
    },
  };
}
