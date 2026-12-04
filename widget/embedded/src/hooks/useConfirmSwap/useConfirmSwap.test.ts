import type { TokenData } from '../../components/TokenList/TokenList.types';
import type { FakeSdk } from '../../test-utils/fakeSdk';
import type {
  ConfirmOptions,
  QuoteResult,
  SdkWarning,
  SelectedWallets,
} from '@rango-dev/sdk';
import type { Token } from 'rango-sdk';

import { warn } from '@rango-dev/logging-core';
import { SdkError } from '@rango-dev/sdk';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { useRefuelQuoteStore, useSwapQuoteStore } from '../../store/quote';
import {
  createFakeSdk,
  createQuoteEntry,
  deepFreeze,
} from '../../test-utils/fakeSdk';
import {
  BNB,
  CONFIRM_RESPONSE,
  CONFIRM_WALLETS,
  ETH,
  USDT,
} from '../../test-utils/quoteMessageGoldens';
import { readView } from '../../test-utils/readView';
import { type Wallet } from '../../types';
import {
  formatOutputAmountChange,
  isRequestFailedError,
} from '../../utils/sdkErrorsAndWarnings';

import { useConfirmSwap } from './useConfirmSwap';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

const settings = vi.hoisted(
  (): { customSlippage: number | null; swapMode: 'swap' | 'refuel' } => ({
    customSlippage: null,
    swapMode: 'swap',
  })
);

vi.mock('../useSwapMode', () => ({
  useSwapMode: () => ({ swapMode: settings.swapMode, isMultiMode: false }),
}));

vi.mock('../../store/AppStore', async (importOriginal) => {
  const { BLOCKCHAINS } = await import('../../test-utils/quoteMessageGoldens');
  const appStore = {
    slippage: 1,
    get customSlippage() {
      return settings.customSlippage;
    },
    getDisabledLiquiditySources: () => ['DEX A'],
    blockchains: () => BLOCKCHAINS,
    tokens: () => [{ blockchain: 'ETH', symbol: 'ETH' }],
  };
  return {
    ...(await importOriginal<object>()),
    useAppStore: () => appStore,
  };
});

vi.mock('@rango-dev/logging-core', () => ({ warn: vi.fn() }));

type ConfirmFn = (
  requestId: string,
  selectedWallets: SelectedWallets,
  options?: ConfirmOptions
) => Promise<QuoteResult>;

const fakeSdk: FakeSdk & { confirm: ReturnType<typeof vi.fn<ConfirmFn>> } =
  Object.assign(createFakeSdk(), { confirm: vi.fn<ConfirmFn>() });
fake.sdk = fakeSdk;

const initialState = useSwapQuoteStore.getState();
const initialRefuelState = useRefuelQuoteStore.getState();
const NOW = 1_700_000_000_000;
const ETH_ADDRESS = '0xAbC0000000000000000000000000000000000001';
const BSC_ADDRESS = '0xdef0000000000000000000000000000000000002';
const [ETH_WALLET, BSC_WALLET] = CONFIRM_WALLETS as [Wallet, Wallet];
const TOKENS = [{ blockchain: 'ETH', symbol: 'ETH' }] as unknown as Token[];

const shortage = (
  blockchain: string,
  address: string,
  asset: typeof ETH,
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

const OUTPUT_CHANGE: SdkWarning = {
  type: 'EXCESSIVE_OUTPUT_AMOUNT_CHANGE',
  message: '',
  metadata: { usdValueChange: -120, percentageChange: -4 },
};

const BALANCE_WARNINGS: SdkWarning[] = [
  shortage('BSC', BSC_ADDRESS, BNB, '3000000000000000', '0', 'FEE'),
  shortage(
    'ETH',
    ETH_ADDRESS,
    ETH,
    '1012000000000000000',
    '500000000000000000',
    'FEE_AND_INPUT_ASSET'
  ),
  shortage(
    'ETH',
    ETH_ADDRESS,
    USDT,
    '25000000000000000000',
    '1234567890123456789',
    'INPUT_ASSET'
  ),
];

type LegacyResult = NonNullable<typeof CONFIRM_RESPONSE.result>;

function confirmResult(
  warnings: SdkWarning[],
  legacy: LegacyResult = structuredClone(CONFIRM_RESPONSE.result!)
): QuoteResult {
  const { resultType, swaps } = legacy.result!;
  return deepFreeze({
    data: { requestAmount: legacy.requestAmount, resultType, swaps },
    metadata: { requestId: legacy.requestId, traceId: null, warnings },
  });
}

function serve(result: QuoteResult) {
  fakeSdk.confirm.mockImplementation(async () => {
    fakeSdk.addConfirmed(result);
    return result;
  });
}

function store() {
  return useSwapQuoteStore.getState();
}

function wallets(): Wallet[] {
  return [{ ...BSC_WALLET }, { ...ETH_WALLET }];
}

let steps: string[] = [];

// A retryable error is retried once after a delay, so the timers run here.
async function run(
  params: { selectedWallets?: Wallet[]; customDestination?: string | null } = {}
) {
  const selectedWallets = params.selectedWallets ?? wallets();
  const { fetch } = readView(useConfirmSwap);
  const pending = fetch({
    selectedWallets,
    customDestination: params.customDestination ?? null,
  });
  await vi.runAllTimersAsync();
  const result = await pending;
  return { result, steps, selectedWallets };
}

function newSwap(
  validated: boolean,
  { slippage = '1', swapMode = 'swap' } = {}
) {
  return {
    requestId: 'confirm',
    options: {
      transactionOptions: {
        slippage,
        validations: { balance: validated, fee: validated },
      },
      swapMode,
    },
  };
}

beforeEach(() => {
  settings.customSlippage = null;
  settings.swapMode = 'swap';
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'], now: NOW });
  vi.mocked(warn).mockClear();
  fakeSdk.clear();
  fakeSdk.confirm.mockReset();
  useSwapQuoteStore.setState(initialState, true);
  useRefuelQuoteStore.setState(initialRefuelState, true);
  store().setInputAmount('1');
  steps = [];
  const { setSelectedQuoteId, resetAlerts } = store();
  useSwapQuoteStore.setState({
    fromToken: TOKENS[0] as TokenData,
    toToken: TOKENS[0] as TokenData,
    selectedQuoteId: 'confirm',
    setSelectedQuoteId: (selectedQuoteId) => {
      steps.push('setSelectedQuoteId');
      setSelectedQuoteId(selectedQuoteId);
    },
    resetAlerts: () => {
      steps.push('resetAlerts');
      resetAlerts();
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useConfirmSwap', () => {
  test('confirms the selected request id with wallet ids and no destination', async () => {
    serve(confirmResult([]));

    await run();

    expect(fakeSdk.confirm).toHaveBeenCalledWith(
      'confirm',
      {
        BSC: { address: BSC_WALLET.address, walletId: 'metamask' },
        ETH: { address: ETH_WALLET.address, walletId: 'metamask' },
      },
      { req: {}, signal: expect.any(AbortSignal) }
    );
  });

  test('passes a custom destination', async () => {
    serve(confirmResult([]));

    await run({ customDestination: '0xdest' });

    expect(fakeSdk.confirm).toHaveBeenCalledWith('confirm', expect.anything(), {
      req: { destination: '0xdest' },
      signal: expect.any(AbortSignal),
    });
  });

  test('drops an empty custom destination', async () => {
    serve(confirmResult([]));

    await run({ customDestination: '' });

    expect(fakeSdk.confirm).toHaveBeenCalledWith('confirm', expect.anything(), {
      req: {},
      signal: expect.any(AbortSignal),
    });
  });

  test('returns the swap to start, with both validations on, and shows the confirmed quote', async () => {
    serve(confirmResult([OUTPUT_CHANGE]));
    const { data, metadata } = createQuoteEntry({ requestId: 'confirm' });
    fakeSdk.addQuotes('route-1', [
      {
        data,
        metadata: {
          ...metadata,
          warnings: [{ type: 'UNKNOWN_PRICE', message: '' }],
        },
      },
    ]);
    useSwapQuoteStore.setState({ quoteRouteId: 'route-1' });
    expect(readView(useSwapQuoteStore.use.warning)).toMatchObject({
      type: 'UNKNOWN_PRICE',
    });

    const { result, steps } = await run();

    expect(result).toEqual({
      swap: newSwap(true),
      error: null,
      warnings: { quote: OUTPUT_CHANGE, balance: null },
    });
    expect(formatOutputAmountChange(OUTPUT_CHANGE.metadata)).toEqual({
      usdValueChange: '-120',
      percentageChange: '-4',
    });
    expect(steps).toEqual(['setSelectedQuoteId', 'resetAlerts']);
    const view = readView(useSwapQuoteStore.use.selectedQuote);
    expect(view).toMatchObject({ requestId: 'confirm', outputAmount: '4.8' });
    expect(store().selectedQuoteId).toBe('confirm');
    expect(readView(useSwapQuoteStore.use.warning)).toBeNull();
  });

  test('turns off the balance and fee validations on a balance message, with wallets sorted by required chain', async () => {
    serve(confirmResult([OUTPUT_CHANGE, ...BALANCE_WARNINGS]));

    const { result, selectedWallets } = await run();

    expect(selectedWallets.map((wallet) => wallet.chain)).toEqual([
      'ETH',
      'BSC',
    ]);
    expect(result.warnings?.balance).toEqual({
      messages: [
        'Needs ≈ 1.012 ETH for input and network fee, but you have 0.5 ETH in your Ethereum wallet.',
        'Needs ≈ 25 USDT for swap, but you have 1.23456789 USDT in your Ethereum wallet.',
        'Needs ≈ 0.003 BNB for network fee, but you have 0 BNB in your BNB Chain wallet.',
      ],
    });
    expect(result.swap).toEqual(newSwap(false));
  });

  test('passes the custom slippage into the transaction options', async () => {
    settings.customSlippage = 2.5;
    serve(confirmResult([]));

    const { result } = await run();

    expect(result.swap).toEqual(newSwap(true, { slippage: '2.5' }));
  });

  test('passes the refuel swap mode through', async () => {
    // Refuel reads its own quote store.
    settings.swapMode = 'refuel';
    useRefuelQuoteStore.getState().setInputAmount('1');
    useRefuelQuoteStore.setState({
      fromToken: TOKENS[0] as TokenData,
      toToken: TOKENS[0] as TokenData,
      selectedQuoteId: 'confirm',
    });
    serve(confirmResult([]));

    const { result } = await run();

    expect(result.swap).toEqual(newSwap(true, { swapMode: 'refuel' }));
  });

  test('returns the swap to start from a zero-swap confirmed quote', async () => {
    const legacy = structuredClone(CONFIRM_RESPONSE.result!);
    legacy.result!.swaps = [];
    legacy.result!.outputAmount = '';
    serve(confirmResult([], legacy));

    const { result, selectedWallets } = await run();

    expect(selectedWallets.map((wallet) => wallet.chain)).toEqual([
      'BSC',
      'ETH',
    ]);
    expect(result.error).toBeNull();
    expect(result.swap).toEqual(newSwap(true));
  });

  test('sends the same request id on a re-confirm', async () => {
    serve(confirmResult([]));

    await run();
    await run();

    expect(fakeSdk.confirm).toHaveBeenCalledTimes(2);
    expect(fakeSdk.confirm.mock.calls.map((call) => call[0])).toEqual([
      'confirm',
      'confirm',
    ]);
  });

  test('sends an empty request id when nothing is selected', async () => {
    useSwapQuoteStore.setState({ selectedQuoteId: null });
    fakeSdk.confirm.mockRejectedValue(
      new SdkError('INVALID_INPUT', 'Bad request id.', {
        metadata: { field: 'requestId', reason: 'EMPTY' },
      } as never)
    );

    await run();

    expect(fakeSdk.confirm).toHaveBeenCalledWith(
      '',
      expect.anything(),
      expect.anything()
    );
  });

  test('returns and logs the slippage error of a thrown unknown slippage and stores nothing', async () => {
    fakeSdk.confirm.mockRejectedValue(
      new SdkError('UNKNOWN_SLIPPAGE', 'Unknown slippage.', {
        metadata: { swapIndex: 1 },
      })
    );
    const before = store();

    const { result, steps } = await run({ customDestination: '0xdest' });

    expect(result).toEqual({
      swap: null,
      error: expect.any(SdkError),
      warnings: null,
    });
    expect(result.error).toMatchObject({
      type: 'UNKNOWN_SLIPPAGE',
      metadata: { swapIndex: 1 },
    });
    expect(steps).toEqual([]);
    expect(store()).toBe(before);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(new Error('confirm swap error'), {
      tags: {
        type: 'UNKNOWN_SLIPPAGE',
        swapIndex: 1,
        initialQuote: null,
        requestBody: {
          requestId: 'confirm',
          selectedWallets: {
            BSC: { address: BSC_WALLET.address, walletId: 'metamask' },
            ETH: { address: ETH_WALLET.address, walletId: 'metamask' },
          },
          destination: '0xdest',
        },
      },
    });
  });

  test('returns a canceled error without logging on a cancel', async () => {
    fakeSdk.confirm.mockRejectedValue(
      new SdkError('REQUEST_CANCELED', 'Canceled.')
    );
    const before = store();

    const { result } = await run();

    expect(result).toEqual({
      swap: null,
      error: expect.any(SdkError),
      warnings: null,
    });
    expect(result.error!.type).toBe('REQUEST_CANCELED');
    expect(warn).not.toHaveBeenCalled();
    expect(store()).toBe(before);
  });

  test('returns a failed request error and stores nothing on an http failure', async () => {
    fakeSdk.confirm.mockRejectedValue(
      new SdkError('SERVER_ERROR', 'Server error.', {
        cause: {
          isAxiosError: true,
          code: 'ERR_BAD_RESPONSE',
          message: 'Request failed with status code 500',
          response: { status: 500, data: {} },
        },
      })
    );
    const before = store();

    const { result } = await run();

    expect(isRequestFailedError(result.error!)).toBe(true);
    expect(result.swap).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(store()).toBe(before);
  });

  test('rejects with a client paused rejection wrapped by the retry check and the sdk error conversion', async () => {
    const paused = new SdkError('CLIENT_PAUSED', 'Paused.');
    fakeSdk.confirm.mockRejectedValue(paused);

    // The retry check throws before any retry delay, so no timers run.
    const { fetch } = readView(useConfirmSwap);
    const thrown = await fetch({
      selectedWallets: wallets(),
      customDestination: null,
    }).then(
      () => null,
      (e: unknown) => e as Error
    );

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown!.message).toBe('Expected an SdkError from the SDK');
    const cause = thrown!.cause as Error;
    expect(cause).not.toBeInstanceOf(SdkError);
    expect(cause.message).toBe(
      'quotes and confirm never reject with CLIENT_PAUSED'
    );
    expect(cause.cause).toBe(paused);
    expect(fakeSdk.confirm).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  test('returns a type-only failed request and logs its sdk type on a body error', async () => {
    fakeSdk.confirm.mockRejectedValue(
      new SdkError('REQUEST_FAILED', 'Route expired.', {
        cause: { ok: false, error: 'Route expired.' },
      })
    );

    const { result } = await run();

    expect(result.error!.type).toBe('REQUEST_FAILED');
    expect(result.error!.metadata).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(new Error('confirm swap error'), {
      tags: expect.objectContaining({
        type: 'REQUEST_FAILED',
        sdkType: 'REQUEST_FAILED',
      }),
    });
  });
});
