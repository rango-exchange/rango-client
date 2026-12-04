import type { SentRequest } from '../test-utils/sdkTransport';
import type { Asset } from 'rango-sdk';

import { SdkError } from '@rango-dev/sdk';
import { beforeAll, describe, expect, test } from 'vitest';

import { stubSdkTransport } from '../test-utils/sdkTransport';

import { sdk } from './httpService';

const ETH: Asset = { blockchain: 'ETH', symbol: 'ETH', address: null };
const USDT: Asset = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
};
const WALLETS = { ETH: { address: '0xabc', walletId: 'metamask' } };

function swap(limits: { fromAmountMaxValue?: string } = {}) {
  return {
    from: { ...ETH, usdPrice: 3000 },
    to: { ...USDT, usdPrice: 1 },
    fromAmount: '1',
    toAmount: '3000',
    fromAmountMinValue: null,
    fromAmountMaxValue: null,
    fromAmountRestrictionType: 'INCLUSIVE',
    recommendedSlippage: null,
    fee: [],
    estimatedTimeInSeconds: 60,
    ...limits,
  };
}

function result(requestId: string, swaps = [swap()]) {
  return {
    requestId,
    outputAmount: '3000',
    resultType: 'OK',
    swaps,
    scores: [],
    tags: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
  };
}

const QUOTES_RESPONSE = {
  from: ETH,
  to: USDT,
  requestAmount: '1',
  routeId: 'route-1',
  results: [
    result('request-ok'),
    result('request-over-limit', [swap({ fromAmountMaxValue: '0.5' })]),
  ],
  diagnosisMessages: [],
  error: null,
  errorCode: null,
  traceId: null,
};

const CONFIRM_RESPONSE = {
  ok: true,
  result: {
    requestId: 'request-ok',
    requestAmount: '1',
    from: ETH,
    to: USDT,
    result: { outputAmount: '3000', resultType: 'OK', swaps: [swap()] },
    validationStatus: [],
    diagnosisMessages: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
  },
  error: null,
  errorCode: null,
  traceId: null,
};

let sent: SentRequest[];

beforeAll(async () => {
  sent = await stubSdkTransport(({ url }) =>
    url.startsWith('/routing/confirm') ? CONFIRM_RESPONSE : QUOTES_RESPONSE
  );
});

describe('the pinned sdk', () => {
  test('spreads request options it has no type for into the quotes post body', async () => {
    const req = {
      maxLength: 1,
      selectedWallets: {},
      swappers: ['Refuel'],
      swappersExclude: false,
      enableCentralizedSwappers: true,
    };

    await sdk().quotes(ETH, USDT, '1', { req });

    expect(sent.at(-1)?.body).toEqual({
      maxLength: 1,
      selectedWallets: {},
      swappers: ['Refuel'],
      swappersExclude: false,
      enableCentralizedSwappers: true,
      from: ETH,
      to: USDT,
      amount: '1',
    });
  });

  test('reads cached quotes by route id as new quote entry values', async () => {
    await sdk().quotes(ETH, USDT, '1');

    const { data: entries, metadata } = sdk().quotes('route-1');
    expect(metadata).toEqual({ traceId: null, routeId: 'route-1' });
    expect(entries.map((entry) => entry.metadata.requestId)).toEqual([
      'request-ok',
      'request-over-limit',
    ]);

    const [ok, overLimit] = entries;
    expect(ok).toEqual({
      data: { requestAmount: '1', resultType: 'OK', swaps: [swap()] },
      metadata: {
        requestId: 'request-ok',
        warnings: [],
        scores: [],
        tags: [],
      },
    });
    expect(ok?.metadata).not.toHaveProperty('error');
    expect(sdk().quotes('route-1').data[0]).not.toBe(ok);

    const error = overLimit?.metadata.error;
    expect(error).toBeInstanceOf(SdkError);
    expect(error?.type).toBe('BRIDGE_LIMIT');
    expect(error?.metadata).toMatchObject({
      limit: 'MAX',
      limitValue: '0.5',
    });
  });

  test('shows a confirmed quote, with its original data, in quote and list reads', async () => {
    await sdk().quotes(ETH, USDT, '1');
    const confirmed = await sdk().confirm('request-ok', WALLETS);

    expect(sent.at(-1)?.body).toEqual({
      requestId: 'request-ok',
      selectedWallets: { ETH: '0xabc' },
    });
    const data = { requestAmount: '1', resultType: 'OK', swaps: [swap()] };
    const warnings = [
      {
        type: 'QUOTE_CONFIRMED',
        message: expect.any(String),
        metadata: { originalData: data },
      },
    ];
    expect(confirmed).toEqual({
      data,
      metadata: { requestId: 'request-ok', traceId: null, warnings },
    });
    expect(sdk().quote('request-ok')).toEqual(confirmed);
    expect(sdk().quotes('route-1').data[0]).toMatchObject({
      data,
      metadata: { requestId: 'request-ok', warnings },
    });
  });
});
