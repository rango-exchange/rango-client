import type { ConfirmSwap } from './useConfirmSwap.types';
import type { PendingSwapSettings } from '../../types';
import type { ConfirmRequest } from '../useFetchConfirmQuote';
import type { SelectedWallets } from '@rango-dev/sdk';

import { warn } from '@rango-dev/logging-core';
import { calculatePendingSwap } from '@rango-dev/queue-manager-rango-preset';
import { useEffect } from 'react';

import { useAppStore } from '../../store/AppStore';
import { useQuoteStore } from '../../store/quote';
import { getOutputAmount } from '../../utils/quote';
import {
  pickQuoteWarning,
  quoteErrorLogTags,
  toBalanceMessages,
  toSdkError,
} from '../../utils/sdkErrorsAndWarnings';
import { getWalletsForNewSwap } from '../../utils/swap';
import { getQuoteChains } from '../../utils/wallets';
import { useFetchConfirmQuote } from '../useFetchConfirmQuote';
import { useSwapMode } from '../useSwapMode';

export function useConfirmSwap(): ConfirmSwap {
  const {
    fromToken,
    toToken,
    inputAmount,
    selectedQuoteId,
    setSelectedQuoteId,
    setConfirmedQuoteId,
    customDestination: customDestinationFromStore,
    resetAlerts,
  } = useQuoteStore()();
  const initialQuote = useQuoteStore().use.selectedQuote();

  const { slippage, customSlippage } = useAppStore();
  const disabledLiquiditySources = useAppStore().getDisabledLiquiditySources();
  const blockchains = useAppStore().blockchains();
  const tokens = useAppStore().tokens();
  const { swapMode } = useSwapMode();

  const userSlippage = customSlippage || slippage;

  const { fetch: fetchConfirm, cancelFetch, loading } = useFetchConfirmQuote();

  useEffect(() => cancelFetch, []);

  const fetch: ConfirmSwap['fetch'] = async (params) => {
    const selectedWallets = params.selectedWallets;
    const customDestination =
      params?.customDestination ?? customDestinationFromStore;

    if (!fromToken || !toToken || !inputAmount) {
      return { swap: null, error: null, warnings: null };
    }

    const wallets = selectedWallets.reduce<SelectedWallets>((acc, wallet) => {
      acc[wallet.chain] = {
        address: wallet.address,
        walletId: wallet.walletType,
      };
      return acc;
    }, {});
    const requestBody: ConfirmRequest = {
      requestId: selectedQuoteId ?? '',
      selectedWallets: wallets,
      destination: customDestination || undefined,
    };

    try {
      const { data, metadata } = await fetchConfirm(requestBody, true);

      setSelectedQuoteId(requestBody.requestId);
      setConfirmedQuoteId(requestBody.requestId);
      const swapSettings: PendingSwapSettings = {
        slippage: userSlippage.toString(),
        disabledSwappersGroups: disabledLiquiditySources,
      };

      const { resultType, swaps } = data;
      const requiredChains = getQuoteChains({
        filter: 'required',
        quote: { swaps },
      });
      selectedWallets.sort(
        (a, b) =>
          requiredChains.indexOf(a.chain) - requiredChains.indexOf(b.chain)
      );

      const balanceMessages = toBalanceMessages(
        metadata.warnings,
        selectedWallets,
        blockchains
      );
      const confirmSwapWarnings = {
        quote: pickQuoteWarning(metadata.warnings),
        balance: balanceMessages.length ? { messages: balanceMessages } : null,
      };

      resetAlerts();

      const swap = calculatePendingSwap({
        inputAmount: inputAmount.toString(),
        bestRoute: {
          requestId: metadata.requestId,
          result: { outputAmount: getOutputAmount(swaps), resultType, swaps },
        },
        wallets: getWalletsForNewSwap(selectedWallets),
        settings: swapSettings,
        validateBalanceOrFee: !confirmSwapWarnings.balance,
        meta: { blockchains, tokens },
        swapMode,
      });

      return { swap, error: null, warnings: confirmSwapWarnings };
    } catch (e: unknown) {
      const error = toSdkError(e);
      if (error.type !== 'REQUEST_CANCELED') {
        warn(new Error('confirm swap error'), {
          tags: { ...quoteErrorLogTags(error), initialQuote, requestBody },
        });
      }
      return { swap: null, error, warnings: null };
    }
  };

  return {
    loading,
    fetch,
    cancelFetch,
  };
}
