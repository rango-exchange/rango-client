/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { SentRequest } from '../test-utils/sdkTransport';
import type { Routing } from '../types';
import type { Token } from 'rango-sdk';

import BigNumber from 'bignumber.js';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { useRefuelQuoteStore, useSwapQuoteStore } from '../store/quote';
import { renderSwapInput } from '../test-utils/renderSwapInput';
import { stubSdkTransport } from '../test-utils/sdkTransport';

const app = vi.hoisted((): { routing: Routing | undefined } => ({
  routing: undefined,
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
    get config() {
      return { routing: app.routing };
    },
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

const ETH = {
  blockchain: 'ETH',
  symbol: 'ETH',
  address: null,
} as Token;
const USDT = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
} as Token;

const QUOTES_RESPONSE = {
  from: ETH,
  to: USDT,
  requestAmount: '1',
  routeId: 'route-1',
  results: [
    {
      requestId: 'request-ok',
      outputAmount: '3000',
      resultType: 'OK',
      swaps: [
        {
          from: { ...ETH, usdPrice: 3000 },
          to: { ...USDT, usdPrice: 1 },
          fromAmount: '1',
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
    },
  ],
  diagnosisMessages: [],
  error: null,
  errorCode: null,
  traceId: null,
};

const INPUTS = {
  fromToken: ETH,
  toToken: USDT,
  inputAmount: '1',
  inputUsdValue: new BigNumber(3000),
};

const initialSwapState = useSwapQuoteStore.getState();
const initialRefuelState = useRefuelQuoteStore.getState();

let sent: SentRequest[];

beforeAll(async () => {
  sent = await stubSdkTransport(() => QUOTES_RESPONSE);
});

beforeEach(() => {
  useSwapQuoteStore.setState(initialSwapState, true);
  useRefuelQuoteStore.setState(initialRefuelState, true);
});

describe('the quotes post body', () => {
  test('carries a max length of 1 for refuel, the selected wallets and the routing flags', async () => {
    app.routing = {
      experimental: 'enabled',
      avoidNativeFee: 'enabled',
      enableCentralizedSwappers: 'enabled',
      maxLength: 3,
    };

    await renderSwapInput({ ...INPUTS, swapMode: 'refuel' });

    expect(sent.at(-1)?.body).toMatchObject({
      from: { blockchain: 'ETH', symbol: 'ETH', address: null },
      to: {
        blockchain: 'ETH',
        symbol: 'USDT',
        address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      },
      amount: '1',
      maxLength: 1,
      selectedWallets: {},
      experimental: true,
      avoidNativeFee: true,
      enableCentralizedSwappers: true,
    });
  });

  test('keeps the configured max length in swap mode and leaves disabled flags out', async () => {
    app.routing = { experimental: 'disabled', maxLength: 3 };

    await renderSwapInput({ ...INPUTS, swapMode: 'swap' });

    const body = sent.at(-1)?.body;
    expect(body).toMatchObject({ maxLength: 3, selectedWallets: {} });
    expect(body).not.toHaveProperty('experimental');
    expect(body).not.toHaveProperty('avoidNativeFee');
    expect(body).not.toHaveProperty('enableCentralizedSwappers');
  });
});
