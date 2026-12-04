import type { Wallet } from '../types';
import type {
  Asset,
  BlockchainMeta,
  ConfirmRouteResponse,
  MultiRouteResponse,
  MultiRouteSimulationResult,
  SwapResult,
} from 'rango-sdk';

/*
 * Server responses shared by the legacy golden recorder and the T2 golden test, so both run on the same input.
 * Every case is one quotes response with its own route ID and the slippage it was requested with.
 */

export const ETH: Asset = { blockchain: 'ETH', symbol: 'ETH', address: null };
export const USDT: Asset = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
};
export const BNB: Asset = { blockchain: 'BSC', symbol: 'BNB', address: null };
const NO_PRICE: Asset = {
  blockchain: 'ETH',
  symbol: 'NOPRICE',
  address: '0x1111111111111111111111111111111111111111',
};

const ETH_USD = 3000;
const BNB_USD = 600;
const USD_PRICES: [Asset, number][] = [
  [ETH, ETH_USD],
  [USDT, 1],
  [BNB, BNB_USD],
];

export const BLOCKCHAINS = [
  { name: 'ETH', shortName: 'Ethereum' },
  { name: 'BSC', shortName: 'BNB Chain' },
] as unknown as BlockchainMeta[];

type SwapOverrides = Partial<
  Pick<
    SwapResult,
    | 'fromAmount'
    | 'fromAmountMinValue'
    | 'fromAmountMaxValue'
    | 'fromAmountRestrictionType'
    | 'recommendedSlippage'
  >
> & { from?: Asset; to?: Asset; toUsdPrice?: number | null };

export function swap(overrides: SwapOverrides = {}): SwapResult {
  const { from = ETH, to = USDT, toUsdPrice, ...rest } = overrides;
  const price = (asset: Asset) =>
    USD_PRICES.find(([token]) => token.symbol === asset.symbol)?.[1] ?? null;
  return {
    swapperId: 'swapper',
    swapperLogo: '',
    swapperType: 'BRIDGE',
    from: {
      ...from,
      logo: '',
      blockchainLogo: '',
      decimals: 18,
      usdPrice: price(from),
    },
    to: {
      ...to,
      logo: '',
      blockchainLogo: '',
      decimals: 18,
      usdPrice: toUsdPrice === undefined ? price(to) : toUsdPrice,
    },
    fromAmount: '1',
    fromAmountPrecision: null,
    fromAmountMinValue: null,
    fromAmountMaxValue: null,
    fromAmountRestrictionType: 'INCLUSIVE',
    toAmount: '1',
    fee: [
      {
        asset: ETH,
        expenseType: 'FROM_SOURCE_WALLET',
        amount: '0.002',
        name: 'Network Fee',
        meta: null,
        // Differs from ETH's price above: the SDK values a fee at its own price, the legacy goldens at ETH's.
        price: 2500,
      },
    ],
    estimatedTimeInSeconds: 60,
    swapChainType: 'INTER_CHAIN',
    routes: null,
    recommendedSlippage: null,
    warnings: [],
    timeStatSeconds: null,
    includesDestinationTx: false,
    maxRequiredSign: 1,
    isWrapped: false,
    ...rest,
  } as unknown as SwapResult;
}

// The SDK reads a quote's output amount from its last swap.
export function withOutputAmount(
  swaps: SwapResult[],
  outputAmount: string
): SwapResult[] {
  return swaps.map((item, index) =>
    index === swaps.length - 1 ? { ...item, toAmount: outputAmount } : item
  );
}

export function result(
  requestId: string,
  outputAmount: string,
  swaps: SwapResult[] = [swap()]
): MultiRouteSimulationResult {
  return {
    requestId,
    outputAmount,
    resultType: 'OK',
    swaps: withOutputAmount(swaps, outputAmount),
    scores: [],
    tags: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
  } as unknown as MultiRouteSimulationResult;
}

function quotesResponse(
  routeId: string,
  results: MultiRouteSimulationResult[],
  extra: Partial<MultiRouteResponse> = {}
): MultiRouteResponse {
  return {
    from: ETH,
    to: USDT,
    requestAmount: '1',
    routeId,
    results,
    diagnosisMessages: [],
    error: null,
    errorCode: null,
    traceId: null,
    ...extra,
  };
}

export type QuotesCase = { slippage: string; response: MultiRouteResponse };

const slipping = (slippage: string, error = false) => ({ error, slippage });

// A second swap carries the output amount, so the failing swap stays as recorded.
const limited = (overrides: SwapOverrides) => [
  swap(overrides),
  swap({ from: USDT }),
];

export const QUOTES_CASES = {
  highValueLoss: {
    slippage: '1',
    response: quotesResponse('route-high-value-loss', [
      result('hvl-high', '2000'),
      result('hvl-low', '2800'),
    ]),
  },
  unknownPrice: {
    slippage: '1',
    response: quotesResponse(
      'route-unknown-price',
      [result('no-price', '100', [swap({ to: NO_PRICE, toUsdPrice: null })])],
      { to: NO_PRICE }
    ),
  },
  insufficientSlippage: {
    slippage: '1',
    response: quotesResponse('route-insufficient-slippage', [
      result('slippage-low', '2990', [
        swap({ recommendedSlippage: slipping('3') }),
        swap({ from: USDT, recommendedSlippage: slipping('0.5') }),
        swap({ from: USDT, recommendedSlippage: slipping('2') }),
      ]),
    ]),
  },
  highSlippage: {
    slippage: '10',
    response: quotesResponse('route-high-slippage', [
      result('slippage-high', '2990', [
        swap({ recommendedSlippage: slipping('1') }),
      ]),
    ]),
  },
  unknownSlippage: {
    slippage: '1',
    response: quotesResponse('route-unknown-slippage', [
      result('slippage-unknown', '2990', [
        swap(),
        swap({ from: USDT, recommendedSlippage: slipping('4', true) }),
        swap({ from: USDT, recommendedSlippage: slipping('6', true) }),
      ]),
    ]),
  },
  bridgeLimits: {
    slippage: '1',
    response: quotesResponse('route-bridge-limits', [
      result('min-inclusive', '2990', limited({ fromAmountMinValue: '1.5' })),
      result(
        'min-exclusive',
        '2990',
        limited({
          fromAmountMinValue: '1',
          fromAmountRestrictionType: 'EXCLUSIVE',
        })
      ),
      result(
        'max-inclusive',
        '2990',
        limited({ fromAmountMaxValue: '0.123456789' })
      ),
      result(
        'max-exclusive',
        '2990',
        limited({
          fromAmountMaxValue: '1',
          fromAmountRestrictionType: 'EXCLUSIVE',
        })
      ),
    ]),
  },
  zeroSwap: {
    slippage: '1',
    response: quotesResponse('route-zero-swap', [
      result('zero-swap', '0', []),
      result('ok', '2990'),
    ]),
  },
  allErrored: {
    slippage: '1',
    response: quotesResponse('route-all-errored', [
      result('over-max', '2990', limited({ fromAmountMaxValue: '0.5' })),
      result('under-min', '2990', limited({ fromAmountMinValue: '2' })),
    ]),
  },
} satisfies Record<string, QuotesCase>;

// Whole-response failures: no Quote at all, and an error in the body.
export const NO_RESULT_RESPONSE = quotesResponse('route-no-result', [], {
  diagnosisMessages: ['No route found for this amount.'],
});
export const BODY_ERROR_RESPONSE = quotesResponse('route-body-error', [], {
  error: 'Something went wrong.',
  diagnosisMessages: ['The server could not route this request.'],
});

/*
 * Confirm: the Quote is worth 3000 USD; the confirmed output is 4% lower (excessive change, no high value loss),
 * and two wallets are short for all three reasons.
 */
export const CONFIRM_QUOTES: QuotesCase = {
  slippage: '1',
  response: quotesResponse(
    'route-confirm',
    [result('confirm', '5', [swap({ to: BNB }), swap({ from: BNB, to: BNB })])],
    { to: BNB }
  ),
};

const short = (
  asset: Asset,
  required: string,
  current: string,
  reason: 'FEE' | 'INPUT_ASSET' | 'FEE_AND_INPUT_ASSET',
  ok = false
) => ({
  asset,
  requiredAmount: { amount: required, decimals: 18 },
  currentAmount: { amount: current, decimals: 18 },
  ok,
  reason,
});

export const CONFIRM_RESPONSE = {
  ok: true,
  error: null,
  errorCode: null,
  traceId: null,
  result: {
    requestId: 'confirm',
    requestAmount: '1',
    from: ETH,
    to: BNB,
    result: {
      outputAmount: '4.8',
      resultType: 'OK',
      swaps: withOutputAmount(
        [swap({ to: BNB }), swap({ from: BNB, to: BNB })],
        '4.8'
      ),
    },
    validationStatus: [
      {
        blockchain: 'ETH',
        wallets: [
          {
            address: '0xAbC0000000000000000000000000000000000001',
            requiredAssets: [
              short(
                ETH,
                '1012000000000000000',
                '500000000000000000',
                'FEE_AND_INPUT_ASSET'
              ),
              short(
                USDT,
                '25000000000000000000',
                '1234567890123456789',
                'INPUT_ASSET'
              ),
            ],
          },
        ],
      },
      {
        blockchain: 'BSC',
        wallets: [
          {
            address: '0xdef0000000000000000000000000000000000002',
            requiredAssets: [
              short(BNB, '3000000000000000', '0', 'FEE'),
              short(
                BNB,
                '1000000000000000',
                '9000000000000000',
                'INPUT_ASSET',
                true
              ),
            ],
          },
        ],
      },
    ],
    diagnosisMessages: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
  },
} as unknown as ConfirmRouteResponse;

export const CONFIRM_WALLETS: Wallet[] = [
  {
    chain: 'ETH',
    address: '0xabc0000000000000000000000000000000000001',
    walletType: 'metamask',
  },
  {
    chain: 'BSC',
    address: '0xDEF0000000000000000000000000000000000002',
    walletType: 'metamask',
  },
];
