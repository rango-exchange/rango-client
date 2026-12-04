import type { SwapMode } from '../hooks/useSwapMode';
import type BigNumber from 'bignumber.js';
import type { PreferenceType, Token } from 'rango-sdk';

import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach } from 'vitest';

import { useSwapInput } from '../hooks/useSwapInput';
import { SwapModeContext } from '../hooks/useSwapMode';
import { eventEmitter } from '../services/eventEmitter';
import { useRefuelQuoteStore, useSwapQuoteStore } from '../store/quote';
import { QuoteEventTypes, WidgetEvents } from '../types';

const ROUTE_EVENTS: string[] = [
  QuoteEventTypes.ROUTE_REQUESTED,
  QuoteEventTypes.ROUTE_NOT_FOUND,
  QuoteEventTypes.ROUTE_FETCH_FAILED,
];

type SwapInputResult = ReturnType<typeof useSwapInput>;

export type RenderSwapInputOptions = {
  fromToken: Token;
  toToken: Token;
  inputAmount: string;
  inputUsdValue: BigNumber;
  sortStrategy?: PreferenceType;
  swapMode?: SwapMode;
  /** The step recorded for an `updateQuotePartialState(key, value)` call. */
  updateStep?: (key: string, value: unknown) => unknown[];
  /** When the request has settled. Defaults to the hook no longer loading. */
  settled?: (current: SwapInputResult) => boolean;
};

afterEach(cleanup);

/*
 * Renders `useSwapInput({ refetchQuote: true })` over the real quote store of
 * the swap mode, seeded with the given inputs, and waits until it settles.
 * Store writes and route events are recorded in order in `steps`. The callers
 * mock the SDK client and the app store.
 */
export async function renderSwapInput(options: RenderSwapInputOptions) {
  const {
    swapMode = 'swap',
    updateStep = (key, value) => [key, value],
    settled = (current) => !current.loading,
  } = options;
  const store = swapMode === 'refuel' ? useRefuelQuoteStore : useSwapQuoteStore;
  const steps: unknown[][] = [];
  const { setQuotesResult, resetQuote, updateQuotePartialState } =
    store.getState();
  store.setState({
    fromToken: options.fromToken,
    toToken: options.toToken,
    inputAmount: options.inputAmount,
    inputUsdValue: options.inputUsdValue,
    sortStrategy: options.sortStrategy ?? 'SMART',
    setQuotesResult: (routeId, requestId) => {
      steps.push(['setQuotesResult', routeId, requestId]);
      setQuotesResult(routeId, requestId);
    },
    resetQuote: () => {
      steps.push(['resetQuote']);
      resetQuote();
    },
    updateQuotePartialState: (key, value) => {
      steps.push(updateStep(key, value));
      updateQuotePartialState(key, value);
    },
  });

  const listener = (event: { type: string; payload?: unknown }) => {
    if (ROUTE_EVENTS.includes(event.type)) {
      steps.push(['event', event.type, event.payload]);
    }
  };
  eventEmitter.on(WidgetEvents.QuoteEvent, listener);
  try {
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        SwapModeContext.Provider,
        { value: { swapMode, isMultiMode: false } },
        children
      );
    const { result } = renderHook(() => useSwapInput({ refetchQuote: true }), {
      wrapper,
    });
    await waitFor(() => {
      if (!settled(result.current)) {
        throw new Error('the quotes request has not settled');
      }
    });
    return { result, steps };
  } finally {
    eventEmitter.off(WidgetEvents.QuoteEvent, listener);
  }
}
