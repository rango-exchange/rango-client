import type { StocksSelection } from '../modes';
import type { Asset } from 'rango-sdk';

import { useEffect, useRef } from 'react';

import { resolveStocksSelection } from '../modes';
import { useAppStore } from '../store/AppStore';
import { useQuoteStore } from '../store/quote';
import {
  isBlockchainExcludedInConfig,
  isTokenExcludedInConfig,
} from '../utils/configs';

import { useSwapMode } from './useSwapMode';

export function useSyncStoresWithConfig() {
  const {
    setInputAmount,
    setToToken,
    setToBlockchain,
    setFromBlockchain,
    resetQuote,
    setFromToken,
    fromToken,
    toToken,
    fromBlockchain,
    toBlockchain,
    setStocksTradeDirection,
    claimForMode,
  } = useQuoteStore()();
  const quoteStore = useQuoteStore();
  const { swapMode } = useSwapMode();

  // Runs first, so the selection left by the other mode sharing the quote store is cleared before config and url apply.
  useEffect(() => {
    claimForMode(swapMode);
  }, [swapMode]);

  const appStore = useAppStore();
  const config = appStore.config;
  const fetchMetaStatus = useAppStore().fetchStatus;
  const blockchains = useAppStore().blockchains();
  const { findToken } = useAppStore();

  const { setAffiliateRef, setAffiliatePercent, setAffiliateWallets } =
    useAppStore();

  const fromTokensConfig = config?.from?.tokens;
  const fromBlockchainsConfig = config?.from?.blockchains;
  const toTokensConfig = config?.to?.tokens;
  const toBlockchainsConfig = config?.to?.blockchains;
  const prevConfigFromToken = useRef<Asset | undefined>(undefined);
  const prevConfigToToken = useRef<Asset | undefined>(undefined);
  const prevConfigFromBlockchain = useRef<string | undefined>(undefined);
  const prevConfigToBlockchain = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (typeof config.amount !== 'undefined') {
      setInputAmount(config.amount.toString());
    }
  }, [config?.amount, swapMode]);

  useEffect(() => {
    if (fetchMetaStatus === 'success') {
      resetQuote();
      const chain = blockchains.find(
        (chain) => chain.name === config?.from?.blockchain
      );
      const fromToken = config?.from?.token;
      const token = fromToken && findToken(fromToken);

      if (chain || (!chain && prevConfigFromBlockchain.current)) {
        setFromBlockchain(chain ?? null);
      }

      if (token) {
        setFromToken({ token, meta: { blockchains } });
      } else if (!token && prevConfigFromToken.current) {
        setFromToken({ token: null });
      }

      prevConfigFromBlockchain.current = config?.from?.blockchain;
      prevConfigFromToken.current = config?.from?.token;
    }
  }, [
    config?.from?.token?.symbol,
    config?.from?.token?.address,
    config?.from?.token?.blockchain,
    config?.from?.blockchain,
    fetchMetaStatus,
    swapMode,
  ]);

  // Skipped in stocks mode: the lists come from the stocks config.
  useEffect(() => {
    if (swapMode === 'stocks') {
      return;
    }
    if (isTokenExcludedInConfig(fromToken, fromTokensConfig)) {
      setFromToken({ token: null });
    }

    if (isBlockchainExcludedInConfig(fromBlockchain, fromBlockchainsConfig)) {
      setFromBlockchain(null);
    }
  }, [fromTokensConfig, fromBlockchainsConfig, swapMode]);

  useEffect(() => {
    if (swapMode === 'stocks') {
      return;
    }
    if (isTokenExcludedInConfig(toToken, toTokensConfig)) {
      setToToken({ token: null });
    }
    if (isBlockchainExcludedInConfig(toBlockchain, toBlockchainsConfig)) {
      setToBlockchain(null);
    }
  }, [toTokensConfig, toBlockchainsConfig, swapMode]);

  useEffect(() => {
    if (fetchMetaStatus === 'success') {
      resetQuote();
      const chain = blockchains.find(
        (chain) => chain.name === config?.to?.blockchain
      );

      const toToken = config?.to?.token;
      const token = toToken && findToken(toToken);

      if (chain || (!chain && prevConfigToBlockchain.current)) {
        setToBlockchain(chain ?? null);
      }

      if (token) {
        setToToken({ token, meta: { blockchains } });
      } else if (!token && prevConfigToToken.current) {
        setToToken({ token: null });
      }

      prevConfigToBlockchain.current = config?.to?.blockchain;
      prevConfigToToken.current = config?.to?.token;
    }
  }, [
    config?.to?.token?.symbol,
    config?.to?.token?.address,
    config?.to?.token?.blockchain,
    config?.to?.blockchain,
    fetchMetaStatus,
    swapMode,
  ]);

  const stocksConfig = config.__UNSTABLE_OR_INTERNAL__?.stocks;

  function applyStocksSelection(
    current: StocksSelection,
    options: { fillStocksSide: boolean }
  ) {
    const next = resolveStocksSelection(
      appStore,
      current,
      { fromToken: config.from?.token, toToken: config.to?.token },
      options
    );
    if (next.direction !== current.direction) {
      setStocksTradeDirection(next.direction);
    }
    if (next.fromToken === undefined && next.toToken === undefined) {
      return;
    }
    resetQuote();
    if (next.fromToken !== undefined) {
      setFromToken(
        next.fromToken
          ? { token: next.fromToken, meta: { blockchains } }
          : { token: null }
      );
    }
    if (next.toToken !== undefined) {
      setToToken(
        next.toToken
          ? { token: next.toToken, meta: { blockchains } }
          : { token: null }
      );
    }
  }

  // On load, and when the ticker or the config tokens change: fills the stock side and fixes both sides.
  useEffect(() => {
    if (swapMode !== 'stocks' || fetchMetaStatus !== 'success') {
      return;
    }
    // Read fresh: the config effects above may have just set the tokens.
    const state = quoteStore.getState();
    applyStocksSelection(
      {
        fromToken: state.fromToken,
        toToken: state.toToken,
        direction: state.stocksTradeDirection,
      },
      { fillStocksSide: true }
    );
  }, [
    swapMode,
    fetchMetaStatus,
    stocksConfig?.ticker,
    stocksConfig?.meta,
    config?.from?.token?.symbol,
    config?.from?.token?.address,
    config?.from?.token?.blockchain,
    config?.to?.token?.symbol,
    config?.to?.token?.address,
    config?.to?.token?.blockchain,
  ]);

  /*
   * When the selected tokens change (switch, url, retry): keeps the direction in sync and replaces
   * tokens that don't belong to their side, without filling a side the user cleared.
   */
  useEffect(() => {
    if (swapMode !== 'stocks' || fetchMetaStatus !== 'success') {
      return;
    }
    const state = quoteStore.getState();
    applyStocksSelection(
      {
        fromToken: state.fromToken,
        toToken: state.toToken,
        direction: state.stocksTradeDirection,
      },
      { fillStocksSide: false }
    );
  }, [swapMode, fetchMetaStatus, fromToken, toToken, stocksConfig?.meta]);

  useEffect(() => {
    setAffiliateRef(config?.affiliate?.ref ?? null);
    setAffiliatePercent(config?.affiliate?.percent ?? null);
    setAffiliateWallets(config?.affiliate?.wallets ?? null);
  }, [
    config?.affiliate?.ref,
    config?.affiliate?.percent,
    config?.affiliate?.wallets,
  ]);
}
