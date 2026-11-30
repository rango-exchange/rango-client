import type { TokenData } from '../components/TokenList/TokenList.types';
import type { AnySdkError, QuoteEntry } from '@rango-dev/sdk';
import type {
  BlockchainMeta,
  MetaResponse,
  PreferenceType,
  Token,
} from 'rango-sdk';
import type { StateCreator } from 'zustand';

import { SdkError } from '@rango-dev/sdk';
import BigNumber from 'bignumber.js';
import { useRef } from 'react';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

import { ZERO } from '../constants/numbers';
import { useSwapMode } from '../hooks/useSwapMode';
import { eventEmitter } from '../services/eventEmitter';
import { sdk } from '../services/httpService';
import {
  QuoteEventTypes,
  type QuoteSdkWarning,
  type SelectedQuote,
  type Wallet,
  WidgetEvents,
} from '../types';
import { isPositiveNumber, sanitizeInputAmount } from '../utils/numbers';
import { toSelectedQuote } from '../utils/quote';
import {
  ensureLeadingZeroForDecimal,
  parseNumericValue,
  removeLeadingZeros,
} from '../utils/sanitizers';
import { getQuoteErrorAndWarning } from '../utils/sdkErrorsAndWarnings';
import { getUsdInputFrom, getUsdOutputFrom } from '../utils/swap';
import { isZeroValue } from '../utils/validation';

import createSelectors from './selectors';

export const getUsdValue = (
  token: Token | null,
  amount: string
): BigNumber | null =>
  token?.usdPrice
    ? new BigNumber(amount || ZERO).multipliedBy(token?.usdPrice || 0)
    : null;

function getQuotes(routeId: string | null): readonly QuoteEntry[] {
  if (!routeId) {
    return [];
  }
  try {
    return sdk().quotes(routeId).data;
  } catch (e) {
    // Both swap modes share one SDK cache, so searches in one can evict the other's Quote list.
    if (
      e instanceof SdkError &&
      e.type === 'INVALID_INPUT' &&
      e.metadata.field === 'routeId' &&
      e.metadata.reason === 'NOT_FOUND'
    ) {
      return [];
    }
    throw e;
  }
}

function getSelectedEntry(
  routeId: string | null,
  selectedQuoteId: string | null
): QuoteEntry | undefined {
  return getQuotes(routeId).find(
    (entry) => entry.metadata.requestId === selectedQuoteId
  );
}

function resolveSelection(
  routeId: string | null,
  selectedQuoteId: string | null
): SelectedQuote | null {
  const entry = getSelectedEntry(routeId, selectedQuoteId);
  return entry ? toSelectedQuote(entry) : null;
}

// TEMPORARY: the legacy confirm's quote, used while it matches the selection.
function getLegacyConfirmedQuote({
  confirmedQuote,
  selectedQuoteId,
}: QuoteState): SelectedQuote | null {
  return confirmedQuote?.requestId === selectedQuoteId ? confirmedQuote : null;
}

// TEMPORARY: reads the legacy confirm's quote first.
function getSelectedQuote(state: QuoteState): SelectedQuote | null {
  return (
    getLegacyConfirmedQuote(state) ??
    resolveSelection(state.quoteRouteId, state.selectedQuoteId)
  );
}

function getSelectedQuoteWarning(
  routeId: string | null,
  selectedQuoteId: string | null
): QuoteSdkWarning | null {
  const entry = getSelectedEntry(routeId, selectedQuoteId);
  if (!entry) {
    return null;
  }
  const { error, warning } = getQuoteErrorAndWarning(entry);
  return error ? null : warning;
}

// Like useShallow, but compares content: each SDK read returns new objects.
function useStable<T>(selector: (state: QuoteState) => T) {
  const prev = useRef<{ json: string; value: T }>();
  return (state: QuoteState): T => {
    const value = selector(state);
    const json = JSON.stringify(value);
    if (prev.current?.json === json) {
      return prev.current.value;
    }
    prev.current = { json, value };
    return value;
  };
}

export type Meta = Pick<MetaResponse, 'blockchains' | 'tokens'>;

export type SetTokenParams =
  | { token: TokenData; meta: { blockchains: BlockchainMeta[] } }
  | { token: null };

type SomeQuoteState = {
  sortStrategy: PreferenceType;
  refetchQuote: boolean;
  error: AnySdkError | null;
};
export type RetryQuote = {
  fromBlockchain: BlockchainMeta | null;
  fromToken?: Token;
  toBlockchain: BlockchainMeta | null;
  toToken?: Token;
  inputAmount: string;
};
export interface QuoteState {
  fromBlockchain: BlockchainMeta | null;
  toBlockchain: BlockchainMeta | null;
  inputAmount: string;
  inputUsdValue: BigNumber | null;
  outputAmount: BigNumber | null;
  outputUsdValue: BigNumber | null;
  fromToken: TokenData | null;
  sortStrategy: PreferenceType;
  toToken: TokenData | null;
  quoteWalletsConfirmed: boolean;
  selectedWallets: Wallet[];
  quoteWarningsConfirmed: boolean;
  refetchQuote: boolean;
  quoteRouteId: string | null;
  selectedQuoteId: string | null;
  // TEMPORARY: set by the legacy confirm flow.
  confirmedQuote: SelectedQuote | null;
  customDestination: string | null;
  error: AnySdkError | null;
  resetQuote: () => void;
  resetAlerts: () => void;

  resetToBlockchain: () => void;
  resetFromBlockchain: () => void;
  setFromBlockchain: (chain: BlockchainMeta | null) => void;
  setToBlockchain: (chian: BlockchainMeta | null) => void;
  setFromToken: (params: SetTokenParams) => void;
  setToToken: (params: SetTokenParams) => void;
  updateQuotePartialState: <K extends keyof SomeQuoteState>(
    key: K,
    value: SomeQuoteState[K]
  ) => void;
  setInputAmount: (amount: string) => void;
  sanitizeInputAmount: (amount: string) => void;
  setSelectedQuoteId: (selectedQuoteId: string | null) => void;
  setQuotesResult: (routeId: string, requestId: string | null) => void;
  // TEMPORARY: set by the legacy confirm flow.
  setConfirmedQuote: (quote: SelectedQuote) => void;
  retry: (retryQuote: RetryQuote) => void;
  switchFromAndTo: (options?: { toToken?: Token }) => void;
  setQuoteWalletConfirmed: (flag: boolean) => void;
  setSelectedWallets: (wallets: Wallet[]) => void;
  setCustomDestination: (address: string | null) => void;
  resetQuoteWallets: () => void;
  setQuoteWarningsConfirmed: (flag: boolean) => void;
}

const initializer: StateCreator<
  QuoteState,
  [['zustand/subscribeWithSelector', never]],
  []
> = (
  set: (
    partial:
      | QuoteState
      | Partial<QuoteState>
      | ((state: QuoteState) => QuoteState | Partial<QuoteState>),
    replace?: boolean | undefined
  ) => void,
  get: () => QuoteState
) => ({
  fromBlockchain: null,
  fromToken: null,
  inputAmount: '',
  outputAmount: null,
  inputUsdValue: new BigNumber(0),
  outputUsdValue: new BigNumber(0),
  toBlockchain: null,
  toToken: null,
  refetchQuote: true,
  sortStrategy: 'SMART',
  quoteRouteId: null,
  selectedQuoteId: null,
  confirmedQuote: null,
  error: null,
  quoteWalletsConfirmed: false,
  selectedWallets: [],
  customDestination: null,
  quoteWarningsConfirmed: false,
  updateQuotePartialState: (key, value) =>
    set((state) => ({
      ...state,
      [key]: value,
    })),
  setSelectedQuoteId: (selectedQuoteId) =>
    set((state) => {
      if (!isPositiveNumber(state.inputAmount)) {
        return {};
      }
      const quote = resolveSelection(state.quoteRouteId, selectedQuoteId);
      if (!quote) {
        return { selectedQuoteId, confirmedQuote: null };
      }
      return {
        selectedQuoteId,
        confirmedQuote: null,
        outputAmount: quote.outputAmount
          ? new BigNumber(quote.outputAmount)
          : null,
        inputUsdValue: getUsdInputFrom(quote) ?? ZERO,
        outputUsdValue: getUsdOutputFrom(quote) ?? ZERO,
      };
    }),
  setQuotesResult: (routeId, requestId) => {
    set({ quoteRouteId: routeId });
    get().setSelectedQuoteId(requestId);
  },
  setConfirmedQuote: (quote) =>
    set((state) => {
      if (!isPositiveNumber(state.inputAmount)) {
        return {};
      }
      return {
        selectedQuoteId: quote.requestId,
        confirmedQuote: quote,
        outputAmount: quote.outputAmount
          ? new BigNumber(quote.outputAmount)
          : null,
        inputUsdValue: getUsdInputFrom(quote) ?? ZERO,
        outputUsdValue: getUsdOutputFrom(quote) ?? ZERO,
      };
    }),
  resetAlerts: () =>
    set(() => ({
      error: null,
    })),
  resetQuote: () =>
    set(() => ({
      selectedQuoteId: null,
      confirmedQuote: null,
      outputAmount: null,
      outputUsdValue: new BigNumber(0),
      quoteRouteId: null,
      refetchQuote: true,
      error: null,
    })),
  setFromBlockchain: (chain) => {
    set((state) => {
      if (state.fromBlockchain?.name === chain?.name) {
        return {};
      }

      return {
        fromBlockchain: chain,
        inputUsdValue: new BigNumber(0),
        ...(state.fromToken && {
          selectedQuoteId: null,
          fromToken: null,
          outputAmount: null,
          outputUsdValue: new BigNumber(0),
        }),
      };
    });
  },
  setFromToken: (params) => {
    return set((state) => ({
      fromToken: params.token,
      ...(params.token && {
        fromBlockchain:
          params.meta.blockchains.find(
            (blockchain) => blockchain.name === params.token.blockchain
          ) ?? null,
      }),
      ...(!!state.inputAmount && {
        inputUsdValue: getUsdValue(params.token, state.inputAmount),
      }),
    }));
  },
  setToBlockchain: (chain) => {
    set((state) => {
      if (state.toBlockchain?.name === chain?.name) {
        return {};
      }

      return {
        toBlockchain: chain,
        ...(state.toToken && {
          selectedQuoteId: null,
          toToken: null,
          outputAmount: null,
          outputUsdValue: new BigNumber(0),
        }),
      };
    });
  },
  setToToken: (params) => {
    return set(() => ({
      toToken: params.token,
      ...(params.token && {
        toBlockchain:
          params.meta.blockchains.find(
            (blockchain) => blockchain.name === params.token.blockchain
          ) ?? null,
      }),
    }));
  },
  sanitizeInputAmount: (amount) => {
    const sanitized = sanitizeInputAmount(amount);

    set(() => ({
      inputAmount: sanitized,
    }));
  },
  setInputAmount: (amount) => {
    let sanitized = parseNumericValue(amount);
    if (!isZeroValue(amount)) {
      // sanitize once a meaningful digit is entered (e.g. "00001" → "1")
      sanitized = removeLeadingZeros(sanitized);
      sanitized = ensureLeadingZeroForDecimal(sanitized);
    }
    set((state) => ({
      inputAmount: sanitized,
      ...(!sanitized && {
        outputAmount: null,
        outputUsdValue: new BigNumber(0),
        selectedQuoteId: null,
      }),
      ...(!!state.fromToken && {
        inputUsdValue: getUsdValue(state.fromToken, sanitized),
      }),
    }));
  },
  retry: (retryQuote) => {
    const { fromBlockchain, fromToken, toBlockchain, toToken, inputAmount } =
      retryQuote;

    set({
      fromBlockchain,
      fromToken,
      inputAmount,
      outputAmount: null,
      inputUsdValue: getUsdValue(fromToken ?? null, inputAmount),
      outputUsdValue: new BigNumber(0),
      toBlockchain,
      toToken,
      selectedQuoteId: null,
    });
  },
  switchFromAndTo: () =>
    set((state) => ({
      fromBlockchain: state.toBlockchain,
      fromToken: state.toToken,
      toBlockchain: state.fromBlockchain,
      toToken: state.fromToken,
      inputAmount: state.outputAmount?.toString() || '',
      inputUsdValue: state.toToken
        ? getUsdValue(state.toToken, state.outputAmount?.toString() || '')
        : new BigNumber(0),
    })),
  resetFromBlockchain: () =>
    set(() => ({
      fromToken: null,
      fromBlockchain: null,
      outputUsdValue: new BigNumber(0),
      inputUsdValue: new BigNumber(0),
      inputAmount: '',
      outputAmount: null,
      selectedQuoteId: null,
    })),
  resetToBlockchain: () =>
    set(() => ({
      toToken: null,
      toBlockchain: null,
      outputAmount: null,
      outputUsdValue: new BigNumber(0),
      selectedQuoteId: null,
    })),
  setQuoteWalletConfirmed: (flag) =>
    set({
      quoteWalletsConfirmed: flag,
    }),
  setSelectedWallets: (wallets) => set({ selectedWallets: wallets }),
  setCustomDestination: (address) => set({ customDestination: address }),
  resetQuoteWallets: () =>
    set({
      quoteWalletsConfirmed: false,
      selectedWallets: [],
      customDestination: null,
    }),
  setQuoteWarningsConfirmed: (flag) => set({ quoteWarningsConfirmed: flag }),
});

const createSwapQuoteSelectors = create<QuoteState>()(
  subscribeWithSelector(initializer)
);
const createRefuelQuoteSelectors = create<QuoteState>()(
  subscribeWithSelector(initializer)
);

/*
 * Adds the derived quote views to a quote store. The state holds only ids
 * (`quoteRouteId` and `selectedQuoteId`); each view is read from the SDK cache
 * on every store update, and `useStable` keeps the last view while the new one
 * has the same content. Calling `createSelectors` on the result again would
 * replace `use` and drop these views.
 */
function withQuoteViews(store: typeof createSwapQuoteSelectors) {
  const withSelectors = createSelectors(store);
  function useSelectedQuoteView() {
    return withSelectors(useStable(getSelectedQuote));
  }
  function useQuoteListView() {
    return withSelectors(useStable((state) => getQuotes(state.quoteRouteId)));
  }
  function useSelectedQuoteWarningView() {
    return withSelectors(
      useStable((state) =>
        getLegacyConfirmedQuote(state)
          ? null
          : getSelectedQuoteWarning(state.quoteRouteId, state.selectedQuoteId)
      )
    );
  }
  const views = {
    /** The Selected quote, resolved from the SDK cache. Kept while its content is the same. */
    selectedQuote: useSelectedQuoteView,
    /** The Quote list of the current route, as the SDK cache's entries. Kept while its content is the same. */
    quotes: useQuoteListView,
    /** The Selected quote's warning, from its SDK cache entry. Null when the entry has an error or the quote is confirmed. */
    warning: useSelectedQuoteWarningView,
  };
  // Both calls mutate in place; the return value only carries the wider type.
  return Object.assign(withSelectors, {
    use: Object.assign(withSelectors.use, views),
  });
}

export const useSwapQuoteStore = withQuoteViews(createSwapQuoteSelectors);
export const useRefuelQuoteStore = withQuoteViews(createRefuelQuoteSelectors);

export function useQuoteStore() {
  const { swapMode } = useSwapMode();
  return swapMode === 'refuel' ? useRefuelQuoteStore : useSwapQuoteStore;
}

const subscribeCallback = (
  selectedState: QuoteState,
  previousSelectedState: QuoteState
) => {
  if (
    selectedState.fromBlockchain !== previousSelectedState.fromBlockchain ||
    selectedState.fromToken !== previousSelectedState.fromToken ||
    selectedState.toBlockchain !== previousSelectedState.toBlockchain ||
    selectedState.toToken !== previousSelectedState.toToken ||
    selectedState.inputAmount !== previousSelectedState.inputAmount
  ) {
    // useEffect hook can not be used in Zustand subscribe
    eventEmitter.emit(WidgetEvents.QuoteEvent, {
      type: QuoteEventTypes.QUOTE_INPUT_UPDATE,
      payload: {
        fromBlockchain: selectedState.fromBlockchain?.name,
        toBlockchain: selectedState.toBlockchain?.name,
        fromToken: selectedState.fromToken
          ? {
              symbol: selectedState.fromToken.symbol,
              name: selectedState.fromToken.name,
              address: selectedState.fromToken.address,
            }
          : undefined,
        toToken: selectedState.toToken
          ? {
              symbol: selectedState.toToken.symbol,
              name: selectedState.toToken.name,
              address: selectedState.toToken.address,
            }
          : undefined,
        requestAmount: selectedState.inputAmount,
      },
    });
  }

  if (selectedState.selectedQuoteId !== previousSelectedState.selectedQuoteId) {
    const quote = getSelectedQuote(selectedState);
    eventEmitter.emit(WidgetEvents.QuoteEvent, {
      type: QuoteEventTypes.QUOTE_OUTPUT_UPDATE,
      payload: quote
        ? {
            requestAmount: quote.requestAmount,
            swaps: quote.swaps,
            outputAmount: quote.outputAmount,
            resultType: quote.resultType,
            tags: quote.tags,
          }
        : null,
    });
  }
};

export const unsubscribeSwapQuoteStore =
  useSwapQuoteStore.subscribe(subscribeCallback);
export const unsubscribeRefuelQuoteStore =
  useRefuelQuoteStore.subscribe(subscribeCallback);
