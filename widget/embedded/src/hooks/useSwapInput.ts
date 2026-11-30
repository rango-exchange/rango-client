import type { Token } from 'rango-sdk';

import { warn } from '@rango-dev/logging-core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppStore } from '../store/AppStore';
import { useQuoteStore } from '../store/quote';
import { QuoteEventTypes } from '../types';
import { debounce } from '../utils/common';
import { buildSwapEstimatePayload } from '../utils/eventPayloads';
import { emitQuoteEvent } from '../utils/events';
import { isPositiveNumber } from '../utils/numbers';
import { getDefaultQuote, sortQuotesBy, toSelectedQuote } from '../utils/quote';
import {
  getQuoteErrorAndWarning,
  httpStatus,
  isRequestFailedError,
  quoteErrorLogTags,
  toSdkError,
} from '../utils/sdkErrorsAndWarnings';
import { isRoutingEnabled } from '../utils/settings';
import { createQuoteRequestBody } from '../utils/swap';
import { areTokensEqual } from '../utils/wallets';

import { useFetchAllQuotes } from './useFetchAllQuotes';
import { useSwapMode } from './useSwapMode';

const DEBOUNCE_DELAY = 600;

type FetchQuoteParams = Omit<
  Parameters<typeof createQuoteRequestBody>[0],
  'fromToken' | 'toToken'
> & { fromToken: Token | null; toToken: Token | null };

type UseSwapInput = {
  fetch: (shouldChangeSelectedQuote?: boolean) => void;
  loading: boolean;
};
type UseSwapInputProps = {
  refetchQuote: boolean;
};
/**
 * a hook for fetching quote based on from and to input values
 * we use this hook in home page
 */
export function useSwapInput({
  refetchQuote,
}: UseSwapInputProps): UseSwapInput {
  const { fetch: fetchQuote, cancelFetch } = useFetchAllQuotes();
  const { excludeLiquiditySources: configExcludeLiquiditySources, routing } =
    useAppStore().config;
  const { connectedWallets } = useAppStore();
  const anyContractWalletConnected = connectedWallets.some(
    (wallet) => wallet.isContractWallet
  );
  const contractCall = anyContractWalletConnected;

  const {
    fromToken,
    toToken,
    inputAmount,
    inputUsdValue,
    selectedQuoteId,
    sortStrategy,
    resetQuote,
    error,
    setQuotesResult,
    updateQuotePartialState,
  } = useQuoteStore()();
  const selectedQuote = useQuoteStore().use.selectedQuote();
  const {
    slippage,
    customSlippage,
    affiliatePercent,
    affiliateRef,
    affiliateWallets,
    fetchStatus,
  } = useAppStore();
  const liquiditySources = useAppStore().getLiquiditySources();
  const disabledLiquiditySources = useAppStore().getDisabledLiquiditySources();
  const excludeLiquiditySources = useAppStore().excludeLiquiditySources();
  const { swapMode } = useSwapMode();

  const [loading, setLoading] = useState(true);
  const prevInputAmount = useRef(inputAmount);
  const userSlippage = customSlippage ?? slippage;
  const tokensValueInvalid = !fromToken || !toToken;
  const shouldSkipRequest =
    tokensValueInvalid ||
    areTokensEqual(fromToken, toToken) ||
    !isPositiveNumber(inputAmount);

  const resetState = (loading: boolean) => {
    setLoading(loading);
  };

  const fetch = (params: FetchQuoteParams) => {
    const {
      fromToken,
      toToken,
      inputAmount,
      liquiditySources,
      excludeLiquiditySources,
      disabledLiquiditySources,
      slippage,
      affiliateRef,
      affiliatePercent,
      affiliateWallets,
    } = params;

    if (!loading) {
      resetState(true);
    }
    if (!shouldSkipRequest && fromToken && toToken) {
      resetQuote();
      const requestBody = createQuoteRequestBody({
        fromToken,
        toToken,
        inputAmount,
        liquiditySources: liquiditySources,
        excludeLiquiditySources,
        disabledLiquiditySources,
        wallets: connectedWallets,
        slippage,
        affiliateRef,
        affiliatePercent,
        affiliateWallets,
        contractCall,
      });
      if (isRoutingEnabled('experimental', routing)) {
        requestBody.experimental = true;
      }

      if (isRoutingEnabled('avoidNativeFee', routing)) {
        requestBody.avoidNativeFee = true;
      }

      if (isRoutingEnabled('enableCentralizedSwappers', routing)) {
        requestBody.enableCentralizedSwappers = true;
      }

      if (routing?.maxLength) {
        requestBody.maxLength = routing.maxLength;
      }

      if (swapMode === 'refuel') {
        requestBody.maxLength = 1;
      }

      const { from, to, amount, ...req } = requestBody;
      fetchQuote({ from, to, amount, req })
        .then((res) => {
          const { routeId } = res.metadata;
          const quotes = res.data.map(toSelectedQuote);
          const sortQuotes = sortQuotesBy(sortStrategy, quotes);
          const quote = getDefaultQuote(selectedQuote, sortQuotes);

          setLoading(false);
          setQuotesResult(routeId, quote?.requestId ?? null);

          if (!quote) {
            return;
          }
          emitQuoteEvent({
            type: QuoteEventTypes.ROUTE_REQUESTED,
            payload: {
              ...buildSwapEstimatePayload(quote),
              routeCount: quotes.length,
            },
          });

          const entry = res.data.find(
            ({ metadata }) => metadata.requestId === quote.requestId
          );
          const { error } = getQuoteErrorAndWarning(entry);
          if (error) {
            throw error;
          }
        })
        .catch((error) => {
          const quoteError = toSdkError(error);
          if (quoteError.type === 'NO_RESULT') {
            emitQuoteEvent({
              type: QuoteEventTypes.ROUTE_NOT_FOUND,
              payload: {
                sourceChain: fromToken.blockchain,
                destinationChain: toToken.blockchain,
                sourceTokenSymbol: fromToken.symbol,
                sourceTokenAddress: fromToken.address,
                destinationTokenSymbol: toToken.symbol,
                destinationTokenAddress: toToken.address,
                inputAmountUsd: inputUsdValue ? inputUsdValue.toNumber() : null,
              },
            });
          } else if (isRequestFailedError(quoteError)) {
            emitQuoteEvent({
              type: QuoteEventTypes.ROUTE_FETCH_FAILED,
              payload: {
                sourceChain: fromToken.blockchain,
                destinationChain: toToken.blockchain,

                errorCode: String(httpStatus(error) ?? ''),
              },
            });
          }
          if (
            quoteError.type === 'NO_RESULT' ||
            isRequestFailedError(quoteError)
          ) {
            resetQuote();
          }

          if (quoteError.type !== 'REQUEST_CANCELED') {
            updateQuotePartialState('error', quoteError);
            setLoading(false);
            warn(new Error('quote error'), {
              tags: {
                ...quoteErrorLogTags(quoteError),
                requestBody,
              },
            });
          }
        });
    }
  };

  const debouncedFetch = useCallback(
    debounce((params: FetchQuoteParams) => {
      fetch(params);
    }, DEBOUNCE_DELAY),
    [shouldSkipRequest]
  );

  useEffect(() => {
    if (!refetchQuote) {
      setLoading(false);
      return;
    }
    if (fetchStatus !== 'success') {
      return;
    }
    if (shouldSkipRequest) {
      setLoading(false);
      if (selectedQuoteId || error) {
        resetQuote();
      }
      return;
    }
    if (!isPositiveNumber(inputAmount) && inputUsdValue?.eq(0)) {
      resetState(false);
      cancelFetch();
      return;
    }

    resetQuote();
    resetState(true);

    let fetchQuotes = fetch;
    if (prevInputAmount.current && prevInputAmount.current != inputAmount) {
      fetchQuotes = debouncedFetch;
    }
    prevInputAmount.current = inputAmount;

    fetchQuotes({
      inputAmount,
      fromToken,
      toToken,
      liquiditySources,
      excludeLiquiditySources,
      disabledLiquiditySources,
      slippage: userSlippage,
      affiliateRef,
      affiliatePercent,
      affiliateWallets,
      contractCall,
    });
    return cancelFetch;
  }, [
    fetchStatus,
    inputAmount,
    fromToken?.symbol,
    fromToken?.address,
    fromToken?.blockchain,
    toToken?.symbol,
    toToken?.address,
    toToken?.blockchain,
    shouldSkipRequest,
    liquiditySources?.length,
    configExcludeLiquiditySources,
    disabledLiquiditySources.length,
    userSlippage,
    affiliateRef,
    affiliatePercent,
    contractCall,
    JSON.stringify(affiliateWallets),
  ]);

  return {
    fetch: () =>
      fetch({
        inputAmount,
        fromToken,
        toToken,
        liquiditySources,
        excludeLiquiditySources,
        disabledLiquiditySources,
        slippage: userSlippage,
        affiliateRef,
        affiliatePercent,
        affiliateWallets,
        contractCall,
      }),
    loading,
  };
}
