import type { ConfirmSwap, NewSwap } from './useConfirmSwap.types';
import type { ConfirmRequest } from '../useFetchConfirmQuote';
import type { ExecutionOptions, SelectedWallets } from '@rango-dev/sdk';

import { warn } from '@rango-dev/logging-core';
import { useEffect } from 'react';

import { useAppStore } from '../../store/AppStore';
import { useQuoteStore } from '../../store/quote';
import {
  pickQuoteWarning,
  quoteErrorLogTags,
  toBalanceMessages,
  toSdkError,
} from '../../utils/sdkErrorsAndWarnings';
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
  const blockchains = useAppStore().blockchains();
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

    const { wallets, derivationPaths } = selectedWallets.reduce<{
      wallets: SelectedWallets;
      derivationPaths: NonNullable<ExecutionOptions['derivationPaths']>;
    }>(
      (acc, wallet) => {
        acc.wallets[wallet.chain] = {
          address: wallet.address,
          walletId: wallet.walletType,
        };
        if (wallet.derivationPath) {
          acc.derivationPaths[wallet.chain] = wallet.derivationPath;
        }
        return acc;
      },
      { wallets: {}, derivationPaths: {} }
    );
    const requestBody: ConfirmRequest = {
      requestId: selectedQuoteId ?? '',
      selectedWallets: wallets,
      destination: customDestination || undefined,
    };

    try {
      const { data, metadata } = await fetchConfirm(requestBody, true);

      setSelectedQuoteId(requestBody.requestId);
      setConfirmedQuoteId(requestBody.requestId);

      const { swaps } = data;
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

      const validated = !confirmSwapWarnings.balance;
      const swap: NewSwap = {
        requestId: metadata.requestId,
        options: {
          transactionOptions: {
            slippage: userSlippage.toString(),
            validations: { balance: validated, fee: validated },
          },
          swapMode,
          ...(Object.keys(derivationPaths).length > 0 && { derivationPaths }),
        },
      };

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
