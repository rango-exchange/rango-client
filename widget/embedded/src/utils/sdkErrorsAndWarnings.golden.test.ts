/*
 * T2: the SDK-backed message module against the legacy goldens (D30), on the same server responses.
 * The goldens keep the old shapes with numeric enum types; `toLegacyError` and `toLegacyWarning` rebuild them from raw SDK values.
 */
import type * as SdkErrorsAndWarnings from './sdkErrorsAndWarnings';
import type * as HttpService from '../services/httpService';
import type { QuotesCase } from '../test-utils/quoteMessageGoldens';
import type { QuoteSdkWarning } from '../types';
import type { AnySdkError } from '@rango-dev/sdk';
import type { MultiRouteResponse } from 'rango-sdk';

import fs from 'node:fs';
import path from 'node:path';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  BLOCKCHAINS,
  BODY_ERROR_RESPONSE,
  CONFIRM_QUOTES,
  CONFIRM_RESPONSE,
  CONFIRM_WALLETS,
  ETH,
  NO_RESULT_RESPONSE,
  QUOTES_CASES,
} from '../test-utils/quoteMessageGoldens';
import { stubSdkTransport } from '../test-utils/sdkTransport';

/*
 * Quote messages need no wallets.
 * The real `getWallet` pulls in every hub3 adapter and `configs` pulls in the wallet utils (UI, ethers);
 * loading those graphs after `vi.resetModules()` times out under the full parallel run.
 */
vi.mock('../services/sdkWallets', () => ({ getWallet: vi.fn() }));
vi.mock('./wallets', () => ({ areTokensEqual: vi.fn() }));

const golden = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../test-utils/quoteMessageGoldens.legacy.json'),
    'utf8'
  )
);

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

/* The numbers the widget's old quote error and warning enums gave each type. */
const LEGACY_ERROR_TYPE = {
  NO_RESULT: 0,
  REQUEST_FAILED: 1,
  REQUEST_CANCELED: 2,
  BRIDGE_LIMIT: 3,
  INSUFFICIENT_SLIPPAGE: 4,
} as const;
const LEGACY_WARNING_TYPE = {
  HIGH_VALUE_LOSS: 0,
  UNKNOWN_PRICE: 1,
  INSUFFICIENT_SLIPPAGE: 2,
  HIGH_SLIPPAGE: 3,
  EXCESSIVE_OUTPUT_AMOUNT_CHANGE: 4,
} as const;

function legacyErrorType(error: AnySdkError): number {
  switch (error.type) {
    case 'REQUEST_FAILED':
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
    case 'SERVER_ERROR':
    case 'INVALID_INPUT':
      return LEGACY_ERROR_TYPE.REQUEST_FAILED;
    case 'UNKNOWN_SLIPPAGE':
      return LEGACY_ERROR_TYPE.INSUFFICIENT_SLIPPAGE;
    case 'NO_RESULT':
    case 'BRIDGE_LIMIT':
    case 'REQUEST_CANCELED':
      return LEGACY_ERROR_TYPE[error.type];
    case 'CLIENT_PAUSED':
    default:
      throw new Error(
        `Unexpected SDK error type ${String((error as { type: unknown }).type)}`
      );
  }
}

function legacyErrorFields(error: AnySdkError) {
  switch (error.type) {
    case 'NO_RESULT':
      return { diagnosisMessage: error.metadata?.diagnosisMessage };
    case 'BRIDGE_LIMIT':
      return {
        swap: error.metadata.swap,
        ...modules.getBridgeLimitMessages(error.metadata),
      };
    case 'UNKNOWN_SLIPPAGE':
      return { swapIndex: error.metadata.swapIndex };
    case 'REQUEST_FAILED':
    case 'BAD_REQUEST':
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
    case 'NOT_FOUND':
    case 'TOO_MANY_REQUESTS':
    case 'SERVER_ERROR':
    case 'INVALID_INPUT':
    case 'REQUEST_CANCELED':
    case 'CLIENT_PAUSED':
    default:
      return {};
  }
}

function toLegacyError(error: AnySdkError | null) {
  return (
    error &&
    plain({ type: legacyErrorType(error), ...legacyErrorFields(error) })
  );
}

function legacyWarningFields(warning: QuoteSdkWarning) {
  switch (warning.type) {
    case 'HIGH_VALUE_LOSS': {
      const { inputUsdValue, outputUsdValue, totalFee, ...rest } =
        warning.metadata;
      return {
        ...rest,
        inputUsdValue: String(inputUsdValue),
        outputUsdValue: String(outputUsdValue),
        totalFee: String(totalFee),
      };
    }
    case 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE':
      return modules.formatOutputAmountChange(warning.metadata);
    case 'INSUFFICIENT_SLIPPAGE': {
      const slippages = modules.getRecommendedSlippagesByIndex(
        warning.metadata
      );
      return {
        recommendedSlippages: Object.keys(slippages).length ? slippages : null,
        minRequiredSlippage: warning.metadata.minRequiredSlippage,
      };
    }
    case 'HIGH_SLIPPAGE':
      return { slippage: warning.metadata.slippage };
    case 'UNKNOWN_PRICE':
      return {};
    default:
      throw new Error(
        `Unexpected warning type ${String((warning as { type: unknown }).type)}`
      );
  }
}

function toLegacyWarning(warning: QuoteSdkWarning | null) {
  return (
    warning &&
    plain({
      type: LEGACY_WARNING_TYPE[warning.type],
      ...legacyWarningFields(warning),
    })
  );
}

let response: unknown;
let modules: typeof HttpService & typeof SdkErrorsAndWarnings;

beforeAll(async () => {
  await stubSdkTransport(() => response);
  vi.resetModules();
  modules = {
    ...(await import('../services/httpService')),
    ...(await import('./sdkErrorsAndWarnings')),
  };
});

async function fetchQuotes({ slippage, response: body }: QuotesCase) {
  response = body;
  return modules.sdk().quotes(ETH, body.to, body.requestAmount, {
    req: { slippage },
  });
}

// One raw message pair per request ID.
async function messagesFor(quotesCase: QuotesCase) {
  await fetchQuotes(quotesCase);
  const { routeId, results } = quotesCase.response;
  const list = modules.sdk().quotes(routeId).data;
  return results.map(({ requestId }) => {
    const entry = list.find(({ metadata }) => metadata.requestId === requestId);
    return { requestId, ...modules.getQuoteErrorAndWarning(entry) };
  });
}

async function cardsFor(quotesCase: QuotesCase) {
  return (await messagesFor(quotesCase)).map(
    ({ requestId, error, warning }) => ({
      requestId,
      error: toLegacyError(error),
      warning: toLegacyWarning(warning),
    })
  );
}

async function sdkErrorFrom(body: MultiRouteResponse): Promise<AnySdkError> {
  response = body;
  try {
    await modules.sdk().quotes(ETH, body.to, body.requestAmount);
  } catch (e) {
    return modules.toSdkError(e);
  }
  throw new Error('expected quotes() to fail');
}

/*
 * D39: where the SDK-backed module deliberately no longer matches the legacy goldens.
 * The golden JSON stays as recorded; each delta is asserted against its raw SDK error type instead.
 */
const ACCEPTED_DELTAS: {
  name: string;
  reason: string;
  response: MultiRouteResponse;
  expected: AnySdkError['type'];
}[] = [
  {
    name: 'bodyError',
    reason:
      'a quotes body error is an SDK REQUEST_FAILED, so it shows as a failed request, not as no route with its diagnosis',
    response: BODY_ERROR_RESPONSE,
    expected: 'REQUEST_FAILED',
  },
];

/*
 * The other accepted delta: a high value loss shows the SDK's `metadata.totalFee`.
 * The SDK values the 0.002 ETH fee at the fee's own price (2500), the legacy widget at its token price (3000).
 */
const HIGH_VALUE_LOSS_FEE_DELTA = { legacy: '6', sdk: '5' };

type LegacyCard = { warning: { totalFee: string } };

describe('sdk messages match the legacy goldens', () => {
  const {
    unknownSlippage: _,
    highValueLoss: __,
    ...parityCases
  } = QUOTES_CASES;

  it.each(Object.entries(parityCases))(
    'matches the legacy quote cards for %s',
    async (name, c) => {
      expect(await cardsFor(c)).toEqual(golden.quotes[name]);
    }
  );

  it('matches the legacy high value loss cards, except for the total fee', async () => {
    const legacyCards: LegacyCard[] = golden.quotes.highValueLoss;
    expect(legacyCards.map(({ warning }) => warning.totalFee)).toEqual([
      HIGH_VALUE_LOSS_FEE_DELTA.legacy,
      HIGH_VALUE_LOSS_FEE_DELTA.legacy,
    ]);

    expect(await cardsFor(QUOTES_CASES.highValueLoss)).toEqual(
      legacyCards.map((card) => ({
        ...card,
        warning: { ...card.warning, totalFee: HIGH_VALUE_LOSS_FEE_DELTA.sdk },
      }))
    );
  });

  it('reports the first unknown swap for an unknown slippage, and keeps its legacy warning', async () => {
    const [messages] = await messagesFor(QUOTES_CASES.unknownSlippage);
    const { error, warning } = messages!;
    expect(toLegacyWarning(warning)).toEqual(
      golden.quotes.unknownSlippage[0].warning
    );
    expect(error).toMatchObject({
      type: 'UNKNOWN_SLIPPAGE',
      metadata: { swapIndex: 1 },
    });
    expect(toLegacyError(error)).toEqual({ type: 4, swapIndex: 1 });
  });

  it('matches the legacy error of a quotes response with no result', async () => {
    expect(toLegacyError(await sdkErrorFrom(NO_RESULT_RESPONSE))).toEqual(
      golden.noResult
    );
  });

  it('names every accepted delta once', () => {
    const names = ACCEPTED_DELTAS.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(golden).toHaveProperty(name);
    }
  });

  it.each(ACCEPTED_DELTAS)(
    'accepts a new error type for $name: $reason',
    async ({ response: body, expected }) => {
      const error = await sdkErrorFrom(body);
      expect(error.type).toBe(expected);
      expect(error.metadata).toBeUndefined();
    }
  );

  it('matches the legacy quote warning and balance messages of a confirm', async () => {
    await fetchQuotes(CONFIRM_QUOTES);
    response = CONFIRM_RESPONSE;
    const eth = CONFIRM_WALLETS[0]!;
    const bsc = CONFIRM_WALLETS[1]!;
    const confirmed = await modules.sdk().confirm('confirm', {
      ETH: { address: eth.address, walletId: eth.walletType },
      BSC: { address: bsc.address, walletId: bsc.walletType },
    });

    const warning = modules.pickQuoteWarning(confirmed.metadata.warnings);
    expect(toLegacyWarning(warning)).toEqual(golden.confirm.quote);
    expect(
      modules.toBalanceMessages(
        confirmed.metadata.warnings,
        CONFIRM_WALLETS,
        BLOCKCHAINS
      )
    ).toEqual(golden.confirm.balance.messages);
  });
});
