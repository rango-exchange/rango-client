import type { PropTypes } from './WidgetProvider.types';
import type { PropsWithChildren } from 'react';

import { setEvmSignerConfig } from '@rango-dev/signer-evm';
import { setSolanaSignerConfig } from '@rango-dev/signer-solana';
import React, { useEffect, useMemo } from 'react';

import { DEFAULT_BASE_URL } from '../../constants';
import { useFetchApiConfig } from '../../hooks/useFetchApiConfig';
import useFontLoader from '../../hooks/useFontLoader';
import QueueManager from '../../QueueManager';
import { initConfig } from '../../utils/configs';
import { getApiKeyFromEnvOrThrow } from '../../utils/env';
import { WidgetWallets } from '../Wallets';
import { WidgetInfo } from '../WidgetInfo';

import { isHubWallet } from './WidgetProvider.helpers';

export function WidgetProvider(props: PropsWithChildren<PropTypes>) {
  const { onUpdateState, config } = props;

  const wallets = config?.wallets;
  if (wallets && !wallets.every(isHubWallet)) {
    throw new Error(
      "Legacy providers aren't supported anymore. Expected a provider with version '1.0.0'."
    );
  }

  const fontFamily = props.config?.theme?.fontFamily;

  const { fetchApiConfig } = useFetchApiConfig();
  const { handleLoadCustomFont } = useFontLoader();

  useEffect(() => {
    void fetchApiConfig().catch(console.log);
  }, []);

  useEffect(() => {
    if (fontFamily) {
      handleLoadCustomFont(fontFamily);
    }
  }, [fontFamily]);

  useMemo(() => {
    initConfig({
      API_KEY: config?.apiKey || getApiKeyFromEnvOrThrow(),
      BASE_URL: config?.apiUrl || DEFAULT_BASE_URL,
      APP_MODE: config?.__UNSTABLE_OR_INTERNAL__?.appMode,
    });
  }, [config.apiKey, config.apiUrl, config.__UNSTABLE_OR_INTERNAL__?.appMode]);

  useEffect(() => {
    if (props.config?.signers?.customSolanaRPC) {
      setSolanaSignerConfig('customRPC', props.config.signers.customSolanaRPC);
    }
  }, [props.config?.signers?.customSolanaRPC]);

  useEffect(() => {
    if (props.config?.signers?.customEthereumRPC) {
      setEvmSignerConfig('customRPC', props.config.signers.customEthereumRPC);
    }
  }, [props.config?.signers?.customEthereumRPC]);

  return (
    <WidgetWallets
      config={{ ...config, wallets }}
      onUpdateState={onUpdateState}>
      <QueueManager apiKey={config.apiKey}>
        <WidgetInfo>{props.children}</WidgetInfo>
      </QueueManager>
    </WidgetWallets>
  );
}
