import type { Wallet } from '../types';
import type {
  AnySdkError,
  HighValueLossLevel,
  QuoteEntry,
  SdkErrorType,
  SdkWarning,
} from '@rango-dev/sdk';
import type { PriceImpactWarningLevel } from '@rango-dev/ui';
import type { Asset } from 'rango-sdk';

import { SdkError } from '@rango-dev/sdk';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  BLOCKCHAINS,
  BNB,
  ETH,
  swap,
  USDT,
} from '../test-utils/quoteMessageGoldens';

import {
  formatOutputAmountChange,
  getBridgeLimitMessages,
  getQuoteErrorAndWarning,
  getQuoteErrorMessage,
  getRecommendedSlippagesByIndex,
  httpStatus,
  isRequestFailedError,
  isRetryableError,
  pickQuoteWarning,
  quoteErrorLogTags,
  toBalanceMessages,
  toSdkError,
} from './sdkErrorsAndWarnings';

const BAD_REQUEST = 400;
const TOO_MANY_REQUESTS = 429;
const BAD_GATEWAY = 502;
const UNAVAILABLE = 503;

function catchError(run: () => unknown): Error {
  try {
    run();
  } catch (e) {
    if (e instanceof Error) {
      return e;
    }
    throw e;
  }
  throw new Error('Expected it to throw');
}

// Types the SDK might add later, which the switches must not pass through silently.
function forgedSdkError(): AnySdkError {
  return new SdkError(
    'FORGED' as unknown as SdkErrorType,
    'Forged.'
  ) as AnySdkError;
}

describe('toSdkError', () => {
  it('returns an sdk error unchanged', () => {
    const error = new SdkError('NO_RESULT', 'No route.', { metadata: {} });
    expect(toSdkError(error)).toBe(error);
  });

  it.each([
    ['an axios cancel', { code: 'ERR_CANCELED' }],
    [
      'an error with an embedded quote error',
      new Error('x', {
        cause: {
          // The numeric type the widget's own quote errors once had.
          type: 0,
          diagnosisMessage: 'No swaps.',
        },
      }),
    ],
    [
      'an error with an unrelated cause',
      new Error('Wallet exploded.', { cause: { foo: 'bar' } }),
    ],
    [
      'a raw axios bad request',
      {
        code: 'ERR_BAD_REQUEST',
        message: 'Request failed with status code 400',
        response: { status: BAD_REQUEST, data: { error: 'Amount too small.' } },
      },
    ],
    ['a plain error', new Error('Network Error')],
    ['a string', 'boom'],
    ['undefined', undefined],
    ['null', null],
  ])('rethrows %s as unexpected, with it as the cause', (_, value) => {
    let thrown: unknown;
    try {
      toSdkError(value);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(SdkError);
    expect((thrown as Error).message).toBe('Expected an SdkError from the SDK');
    expect((thrown as Error).cause).toBe(value);
  });
});

const httpCause = (status?: number, code?: string, data?: unknown) => ({
  isAxiosError: true,
  code,
  message: 'Request failed with status code 503',
  response: status === undefined ? undefined : { status, data },
});

/* D39: a quote error is classified by its SDK type only; its cause never changes what the widget makes of it. */

const HTTP_FAMILY = [
  'REQUEST_FAILED',
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'TOO_MANY_REQUESTS',
  'SERVER_ERROR',
] as const;

const HTTP_FAMILY_CAUSES = [
  ['no cause', undefined],
  ['an axios cancel cause', httpCause(undefined, 'ERR_CANCELED')],
  [
    'an axios 4xx cause',
    httpCause(BAD_REQUEST, 'ERR_BAD_REQUEST', { error: 'Amount too small.' }),
  ],
  [
    'an axios 4xx cause without a body',
    httpCause(TOO_MANY_REQUESTS, 'ERR_BAD_REQUEST'),
  ],
  ['an axios 5xx cause', httpCause(UNAVAILABLE, 'ERR_BAD_RESPONSE')],
  ['an axios network error', httpCause(undefined, 'ERR_NETWORK')],
  [
    'a quotes body cause',
    { error: 'Something went wrong.', diagnosisMessages: ['No route.'] },
  ],
  ['a confirm body cause', { ok: false, error: 'Route expired.' }],
  ['a confirm body cause without an error', { ok: false }],
  ['a confirm body cause with an empty error', { ok: false, error: '' }],
] as const;

const HTTP_FAMILY_ERRORS = HTTP_FAMILY.flatMap((type) =>
  HTTP_FAMILY_CAUSES.map(
    ([label, cause]) =>
      [
        `${type} with ${label}`,
        type,
        () => new SdkError(type, 'Failed.', { cause }),
      ] as const
  )
);

describe('getBridgeLimitMessages', () => {
  it.each([
    ['MIN', '1.5', false, 'Required: >= 1.5 ETH', 'increase'],
    ['MIN', '1', true, 'Required: > 1 ETH', 'increase'],
    ['MAX', '0.123456789', false, 'Required: <= 0.123456 ETH', 'decrease'],
    ['MAX', '1', true, 'Required: < 1 ETH', 'decrease'],
  ] as const)(
    'formats a %s limit of %s (exclusive: %s) as "%s"',
    (limit, limitValue, exclusive, fromAmountRangeError, advice) => {
      expect(
        getBridgeLimitMessages({ swap: swap(), limit, limitValue, exclusive })
      ).toEqual({
        fromAmountRangeError,
        recommendation: `Bridge Limit Error: Please ${advice} your amount.`,
      });
    }
  );
});

/* What the widget logs, shows and branches on for an sdk error. */
type ErrorOutcome = {
  tags: Record<string, unknown>;
  message: string;
  // What the widget branches on for it, if anything.
  shows: 'NO_RESULT' | 'REQUEST_FAILED' | 'REQUEST_CANCELED' | null;
};

const NO_ROUTES = 'No Routes Found.';
const GENERIC = 'Failed Network, Please retry your swap.';
const INVALID_INPUT_MESSAGE =
  "This request couldn't be processed. Please check your swap details and try again.";

const canceledOutcome: ErrorOutcome = {
  tags: { type: 'REQUEST_CANCELED' },
  message: '',
  shows: 'REQUEST_CANCELED',
};
const noResultOutcome = (diagnosisMessage?: string): ErrorOutcome => ({
  tags: diagnosisMessage
    ? { type: 'NO_RESULT', diagnosisMessage }
    : { type: 'NO_RESULT' },
  message: diagnosisMessage ?? NO_ROUTES,
  shows: 'NO_RESULT',
});
// An http-family failure also logs its sdk type.
const failedOutcome = (sdkType: string): ErrorOutcome => ({
  tags: { type: 'REQUEST_FAILED', sdkType },
  message: GENERIC,
  shows: 'REQUEST_FAILED',
});
const bridgeLimitOutcome = (
  fromAmountRangeError: string,
  advice: 'increase' | 'decrease'
): ErrorOutcome => ({
  tags: {
    type: 'BRIDGE_LIMIT',
    swap: swap(),
    fromAmountRangeError,
    recommendation: `Bridge Limit Error: Please ${advice} your amount.`,
  },
  message: '',
  shows: null,
});

/* Every sdk error fixture above, with what the widget makes of it. */
const SDK_ERRORS: [string, () => AnySdkError, ErrorOutcome][] = [
  [
    'a canceled sdk error',
    () => new SdkError('REQUEST_CANCELED', 'The request was canceled.'),
    canceledOutcome,
  ],
  ...HTTP_FAMILY_ERRORS.map(
    ([name, type, makeError]): [string, () => AnySdkError, ErrorOutcome] => [
      name,
      makeError,
      failedOutcome(type),
    ]
  ),
  [
    'no result with a diagnosis message',
    () =>
      new SdkError('NO_RESULT', 'No result.', {
        metadata: { diagnosisMessage: 'No route found.' },
      }),
    noResultOutcome('No route found.'),
  ],
  [
    'no result without metadata',
    () => new SdkError('NO_RESULT', 'No result.', { metadata: {} }),
    noResultOutcome(),
  ],
  ...(
    [
      ['MIN', '1.5', false, 'Required: >= 1.5 ETH', 'increase'],
      ['MIN', '1', true, 'Required: > 1 ETH', 'increase'],
      ['MAX', '0.123456789', false, 'Required: <= 0.123456 ETH', 'decrease'],
      ['MAX', '1', true, 'Required: < 1 ETH', 'decrease'],
    ] as const
  ).map(
    ([limit, limitValue, exclusive, range, advice]): [
      string,
      () => AnySdkError,
      ErrorOutcome
    ] => [
      `a ${limit} bridge limit of ${limitValue} (exclusive: ${exclusive})`,
      () =>
        new SdkError('BRIDGE_LIMIT', 'Out of range.', {
          metadata: { swap: swap(), limit, limitValue, exclusive },
        }),
      bridgeLimitOutcome(range, advice),
    ]
  ),
  ...[0, 2].map((swapIndex): [string, () => AnySdkError, ErrorOutcome] => [
    `an unknown slippage at swap ${swapIndex}`,
    () =>
      new SdkError('UNKNOWN_SLIPPAGE', 'Unknown slippage.', {
        metadata: { swapIndex },
      }),
    {
      tags: { type: 'UNKNOWN_SLIPPAGE', swapIndex },
      message:
        "The slippage couldn't be calculated at the moment. Refreshing the route may fix the problem",
      shows: null,
    },
  ]),
  [
    'an invalid input',
    () =>
      new SdkError('INVALID_INPUT', 'Bad amount.', {
        metadata: { field: 'amount', reason: 'NOT_POSITIVE' },
      }),
    {
      tags: { type: 'INVALID_INPUT' },
      message: INVALID_INPUT_MESSAGE,
      shows: null,
    },
  ],
];

describe('the raw error helpers', () => {
  it.each(SDK_ERRORS)(
    'log, format and classify %s',
    (_, makeError, expected) => {
      const error = makeError();

      expect(quoteErrorLogTags(error)).toEqual(expected.tags);
      expect(getQuoteErrorMessage(error)).toBe(expected.message);
      expect(error.type === 'NO_RESULT').toBe(expected.shows === 'NO_RESULT');
      expect(isRequestFailedError(error)).toBe(
        expected.shows === 'REQUEST_FAILED'
      );
      expect(error.type === 'REQUEST_CANCELED').toBe(
        expected.shows === 'REQUEST_CANCELED'
      );
    }
  );

  it.each(SDK_ERRORS)(
    'never log the sdk error, its metadata or its cause for %s',
    (_, makeError) => {
      const error = makeError();
      const tags = quoteErrorLogTags(error);

      for (const field of ['cause', 'stack', 'message', 'metadata']) {
        expect(tags).not.toHaveProperty(field);
      }
      const values = Object.values(tags);
      expect(values).not.toContain(error);
      if (error.cause !== undefined) {
        expect(values).not.toContain(error.cause);
      }
    }
  );
});

describe.each<[string, (error: AnySdkError) => unknown]>([
  ['isRequestFailedError', isRequestFailedError],
  ['getQuoteErrorMessage', getQuoteErrorMessage],
  ['quoteErrorLogTags', quoteErrorLogTags],
])('%s', (_, readError) => {
  it('throws a plain error caused by a client paused', () => {
    const error = new SdkError('CLIENT_PAUSED', 'Paused.');
    const thrown = catchError(() => readError(error));
    expect(thrown).not.toBeInstanceOf(SdkError);
    expect(thrown.message).toBe(
      'quotes and confirm never reject with CLIENT_PAUSED'
    );
    expect(thrown.cause).toBe(error);
  });

  it('throws on an sdk error type it does not know', () => {
    expect(() => readError(forgedSdkError())).toThrow(
      'Unexpected SDK error type FORGED'
    );
  });
});

describe('getQuoteErrorMessage', () => {
  it.each<[string, AnySdkError, string]>([
    [
      'no result with a diagnosis message',
      new SdkError('NO_RESULT', 'No result.', {
        metadata: { diagnosisMessage: 'No route.' },
      }),
      'No route.',
    ],
    [
      'no result without a diagnosis message',
      new SdkError('NO_RESULT', 'No result.', { metadata: {} }),
      NO_ROUTES,
    ],
    ['a server error', new SdkError('SERVER_ERROR', 'Failed.'), GENERIC],
    ['a cancel', new SdkError('REQUEST_CANCELED', 'Canceled.'), ''],
    [
      'an invalid input',
      new SdkError('INVALID_INPUT', 'Bad amount.', {
        metadata: { field: 'amount', reason: 'NOT_POSITIVE' },
      }),
      INVALID_INPUT_MESSAGE,
    ],
    [
      'an unknown slippage',
      new SdkError('UNKNOWN_SLIPPAGE', 'Unknown slippage.', {
        metadata: { swapIndex: 0 },
      }),
      "The slippage couldn't be calculated at the moment. Refreshing the route may fix the problem",
    ],
    [
      'a bridge limit',
      new SdkError('BRIDGE_LIMIT', 'Out of range.', {
        metadata: {
          swap: swap(),
          limit: 'MIN',
          limitValue: '1.5',
          exclusive: false,
        },
      }),
      '',
    ],
  ])('formats %s', (_, error, message) => {
    expect(getQuoteErrorMessage(error)).toBe(message);
  });
});

const warning = {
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
  highFee: { type: 'HIGH_FEE', message: '', metadata: { totalFee: 50 } },
  longDuration: {
    type: 'LONG_DURATION',
    message: '',
    metadata: { estimatedTimeInSeconds: 7200 },
  },
} satisfies Record<string, SdkWarning>;

const emptyInsufficientSlippage = {
  ...warning.insufficientSlippage,
  metadata: { recommendedSlippages: [], minRequiredSlippage: '1' },
} satisfies SdkWarning;

describe('formatOutputAmountChange', () => {
  it('formats both changes as strings', () => {
    expect(formatOutputAmountChange(warning.excessive.metadata)).toEqual({
      usdValueChange: '-120',
      percentageChange: '-4',
    });
  });
});

describe('getRecommendedSlippagesByIndex', () => {
  it('keys the slippages by swap index', () => {
    expect(
      getRecommendedSlippagesByIndex(warning.insufficientSlippage.metadata)
    ).toEqual({ 0: '3', 2: '2' });
  });

  it('is empty without recommendations', () => {
    expect(
      getRecommendedSlippagesByIndex(emptyInsufficientSlippage.metadata)
    ).toEqual({});
  });
});

describe('pickQuoteWarning', () => {
  it.each([
    'highValueLoss',
    'excessive',
    'unknownPrice',
    'insufficientSlippage',
    'highSlippage',
  ] as const)('picks the raw %s warning itself', (name) => {
    expect(pickQuoteWarning([warning[name]])).toBe(warning[name]);
  });

  it("keeps the sdk's values and total fee of a high value loss", () => {
    expect(pickQuoteWarning([warning.highValueLoss])).toMatchObject({
      type: 'HIGH_VALUE_LOSS',
      metadata: {
        inputUsdValue: 3000,
        outputUsdValue: 2000,
        priceImpact: -33.3,
        totalFee: 5,
        warningLevel: 'high',
      },
    });
  });

  it('ignores high fee, long duration and insufficient balance warnings', () => {
    const balance: SdkWarning = {
      type: 'INSUFFICIENT_BALANCE',
      message: '',
      metadata: {
        blockchain: 'ETH',
        address: '0x1',
        asset: ETH,
        required: { amount: '2', decimals: 0 },
        current: { amount: '1', decimals: 0 },
        reason: 'FEE',
      },
    };
    expect(
      pickQuoteWarning([warning.highFee, warning.longDuration, balance])
    ).toBeNull();
  });

  it.each([
    [['highSlippage', 'excessive', 'highValueLoss'], 'HIGH_VALUE_LOSS'],
    [
      ['highSlippage', 'unknownPrice', 'excessive'],
      'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
    ],
    [['highSlippage', 'insufficientSlippage', 'unknownPrice'], 'UNKNOWN_PRICE'],
    [
      ['highFee', 'highSlippage', 'insufficientSlippage'],
      'INSUFFICIENT_SLIPPAGE',
    ],
  ] as const)('picks by priority from %j', (names, expected) => {
    const warnings = names.map((name) => warning[name]);
    expect(pickQuoteWarning(warnings)?.type).toBe(expected);
  });

  it('picks the raw warning itself among others', () => {
    expect(pickQuoteWarning([warning.highSlippage, warning.unknownPrice])).toBe(
      warning.unknownPrice
    );
  });
});

describe('pickQuoteWarning over every warning', () => {
  const ALL_WARNINGS: SdkWarning[] = [...Object.values(warning)];

  it.each([
    ['at once', ALL_WARNINGS],
    ['in reverse', [...ALL_WARNINGS].reverse()],
  ])('picks the high value loss from every warning %s', (_, warnings) => {
    expect(pickQuoteWarning(warnings)).toBe(warning.highValueLoss);
  });

  it('picks nothing from no warnings', () => {
    expect(pickQuoteWarning([])).toBeNull();
  });
});

const balanceWarning = (
  blockchain: string,
  address: string,
  asset: Asset,
  required: string,
  current: string,
  reason: 'FEE' | 'INPUT_ASSET' | 'FEE_AND_INPUT_ASSET'
): SdkWarning => ({
  type: 'INSUFFICIENT_BALANCE',
  message: '',
  metadata: {
    blockchain,
    address,
    asset,
    required: { amount: required, decimals: 18 },
    current: { amount: current, decimals: 18 },
    reason,
  },
});

describe('toBalanceMessages', () => {
  const ethShortForBoth = balanceWarning(
    'ETH',
    '0xAbC1',
    ETH,
    '1012000000000000000',
    '500000000000000000',
    'FEE_AND_INPUT_ASSET'
  );
  const bscShortForFee = balanceWarning(
    'BSC',
    '0xdef2',
    BNB,
    '3000000000000000',
    '0',
    'FEE'
  );
  const ethShortForSwap = balanceWarning(
    'ETH',
    '0xabc1',
    USDT,
    '25000000000000000000',
    '1234567890123456789',
    'INPUT_ASSET'
  );
  const wallets: Wallet[] = [
    { chain: 'BSC', address: '0xDEF2', walletType: 'metamask' },
    { chain: 'ETH', address: '0xabc1', walletType: 'metamask' },
  ];

  it('builds one message per warning, in wallet order then server order', () => {
    expect(
      toBalanceMessages(
        [ethShortForBoth, bscShortForFee, ethShortForSwap],
        wallets,
        BLOCKCHAINS
      )
    ).toEqual([
      'Needs ≈ 0.003 BNB for network fee, but you have 0 BNB in your BNB Chain wallet.',
      'Needs ≈ 1.012 ETH for input and network fee, but you have 0.5 ETH in your Ethereum wallet.',
      'Needs ≈ 25 USDT for swap, but you have 1.23456789 USDT in your Ethereum wallet.',
    ]);
  });

  it('skips warnings that match no wallet by chain and address', () => {
    const otherAddress = balanceWarning('ETH', '0x9', ETH, '1', '0', 'FEE');
    const otherChain = balanceWarning('BSC', '0xabc1', BNB, '1', '0', 'FEE');
    expect(
      toBalanceMessages([otherAddress, otherChain], wallets, BLOCKCHAINS)
    ).toEqual([]);
  });

  it('keeps repeated warnings', () => {
    expect(
      toBalanceMessages([bscShortForFee, bscShortForFee], wallets, BLOCKCHAINS)
    ).toHaveLength(2);
  });

  it('ignores warnings other than insufficient balance', () => {
    expect(
      toBalanceMessages([warning.highSlippage], wallets, BLOCKCHAINS)
    ).toEqual([]);
  });
});

/* D39: whether a failed request is retried depends on its sdk type only. */

const RETRY_TABLE = [
  [new SdkError('REQUEST_FAILED', 'Failed.'), true],
  [new SdkError('BAD_REQUEST', 'Bad request.'), false],
  [new SdkError('UNAUTHORIZED', 'Unauthorized.'), false],
  [new SdkError('FORBIDDEN', 'Forbidden.'), false],
  [new SdkError('NOT_FOUND', 'Not found.'), true],
  [new SdkError('TOO_MANY_REQUESTS', 'Slow down.'), true],
  [new SdkError('SERVER_ERROR', 'Server error.'), true],
  [new SdkError('REQUEST_CANCELED', 'Canceled.'), false],
  [new SdkError('NO_RESULT', 'No result.', { metadata: {} }), false],
  [
    new SdkError('BRIDGE_LIMIT', 'Out of range.', {
      metadata: {
        swap: swap(),
        limit: 'MIN',
        limitValue: '2',
        exclusive: false,
      },
    }),
    false,
  ],
  [
    new SdkError('UNKNOWN_SLIPPAGE', 'Unknown slippage.', {
      metadata: { swapIndex: 0 },
    }),
    false,
  ],
  [
    new SdkError('INVALID_INPUT', 'Bad amount.', {
      metadata: { field: 'amount', reason: 'NOT_POSITIVE' },
    }),
    false,
  ],
  [new SdkError('CLIENT_PAUSED', 'Paused.'), 'throws'],
] as const;

// Every sdk error type has a row.
true satisfies SdkErrorType extends (typeof RETRY_TABLE)[number][0]['type']
  ? true
  : false;

describe('isRetryableError', () => {
  it.each<[string, unknown, boolean]>([
    ...RETRY_TABLE.flatMap(([error, expected]): [string, unknown, boolean][] =>
      expected === 'throws'
        ? []
        : [[`a ${error.type} without a cause`, error, expected]]
    ),
    [
      'a REQUEST_FAILED with an axios cancel cause',
      new SdkError('REQUEST_FAILED', 'The request failed.', {
        cause: httpCause(undefined, 'ERR_CANCELED'),
      }),
      true,
    ],
    [
      'a REQUEST_CANCELED with an axios cancel cause',
      new SdkError('REQUEST_CANCELED', 'Canceled.', {
        cause: httpCause(undefined, 'ERR_CANCELED'),
      }),
      false,
    ],
    [
      'a REQUEST_FAILED with a cause only flagged like axios',
      new SdkError('REQUEST_FAILED', 'The request failed.', {
        cause: { isAxiosError: 'yes', response: { status: BAD_GATEWAY } },
      }),
      true,
    ],
    [
      'a REQUEST_FAILED with a body cause and no axios cause',
      new SdkError('REQUEST_FAILED', 'Route expired.', {
        cause: { ok: false, error: 'Route expired.' },
      }),
      true,
    ],
    ['a value that is not an sdk error', new Error('Network Error'), true],
  ])('decides %s is retryable: %s', (_, error, expected) => {
    expect(isRetryableError(error)).toBe(expected);
  });

  it.each<[string, AnySdkError]>([
    ...RETRY_TABLE.flatMap(([error, expected]): [string, AnySdkError][] =>
      expected === 'throws' ? [[`a ${error.type} without a cause`, error]] : []
    ),
    [
      'a CLIENT_PAUSED with an axios 5xx cause',
      new SdkError('CLIENT_PAUSED', 'Paused.', {
        cause: httpCause(BAD_GATEWAY, 'ERR_BAD_RESPONSE'),
      }),
    ],
  ])('throws a plain error caused by %s', (_, error) => {
    const thrown = catchError(() => isRetryableError(error));
    expect(thrown).not.toBeInstanceOf(SdkError);
    expect(thrown.message).toBe(
      `quotes and confirm never reject with ${error.type}`
    );
    expect(thrown.cause).toBe(error);
  });

  it('throws on an sdk error type it does not know', () => {
    expect(() => isRetryableError(forgedSdkError())).toThrow(
      'Unexpected SDK error type FORGED'
    );
  });
});

// The one place the widget still reads an SdkError's cause (`ROUTE_FETCH_FAILED.errorCode`).
describe('httpStatus', () => {
  it('reads the status of an axios cause', () => {
    const error = new SdkError('BAD_REQUEST', 'Bad request.', {
      cause: httpCause(BAD_REQUEST, 'ERR_BAD_REQUEST'),
    });
    expect(httpStatus(error)).toBe(BAD_REQUEST);
  });

  it('has no status without an axios response', () => {
    expect(
      httpStatus(
        new SdkError('REQUEST_FAILED', 'The request failed.', {
          cause: httpCause(undefined, 'ERR_CANCELED'),
        })
      )
    ).toBeUndefined();
    expect(
      httpStatus(
        new SdkError('REQUEST_FAILED', 'Failed.', {
          cause: { ok: false, error: 'Failed.' },
        })
      )
    ).toBeUndefined();
    expect(httpStatus({ response: { status: 500 } })).toBeUndefined();
  });

  it('does not treat a cause that is not flagged as an axios error as http', () => {
    const lookalike = new SdkError('SERVER_ERROR', 'Server error.', {
      cause: { isAxiosError: 'yes', response: { status: BAD_GATEWAY } },
    });
    expect(httpStatus(lookalike)).toBeUndefined();
  });
});

describe('the high value loss warning level', () => {
  it('is assignable to the ui price impact level', () => {
    expectTypeOf<HighValueLossLevel>().toExtend<PriceImpactWarningLevel>();
  });
});

describe('getQuoteErrorAndWarning', () => {
  const limitedSwap = swap({ fromAmountMinValue: '2' });
  const bridgeLimit = new SdkError('BRIDGE_LIMIT', 'Out of range.', {
    metadata: {
      swap: limitedSwap,
      limit: 'MIN',
      limitValue: '2',
      exclusive: false,
    },
  });
  const entry = (warnings: SdkWarning[], error?: AnySdkError) =>
    ({
      data: { swaps: [limitedSwap] },
      metadata: { warnings, ...(error ? { error } : {}) },
    } as unknown as QuoteEntry);
  const withError = entry([], bridgeLimit);
  const withWarning = entry([warning.highSlippage]);
  const withBoth = entry([warning.unknownPrice], bridgeLimit);
  const noResult = entry(
    [warning.unknownPrice],
    new SdkError('NO_RESULT', 'No swaps.', { metadata: {} })
  );

  it("returns an entry's own error", () => {
    const messages = getQuoteErrorAndWarning(withError);
    expect(messages.error).toBe(bridgeLimit);
    expect(messages.warning).toBeNull();
  });

  it("returns an entry's own warning", () => {
    const messages = getQuoteErrorAndWarning(withWarning);
    expect(messages.error).toBeNull();
    expect(messages.warning).toBe(warning.highSlippage);
  });

  it("returns an entry's own error and warning together", () => {
    const messages = getQuoteErrorAndWarning(withBoth);
    expect(messages.error).toBe(bridgeLimit);
    expect(messages.warning).toBe(warning.unknownPrice);
  });

  it('drops a no result entry error and keeps its warning', () => {
    const messages = getQuoteErrorAndWarning(noResult);
    expect(messages.error).toBeNull();
    expect(messages.warning).toBe(warning.unknownPrice);
  });

  it('gives nothing without an entry', () => {
    expect(getQuoteErrorAndWarning(undefined)).toEqual({
      error: null,
      warning: null,
    });
  });
});
