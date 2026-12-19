import type { WidgetConfig } from '@rango-dev/widget-embedded';

import { Widget } from '@rango-dev/widget-embedded';
import React, { useRef } from 'react';
import { Route, Routes, useSearchParams } from 'react-router-dom';

import {
  RPC_URLS,
  TON_CONNECT_MANIFEST_URL,
  TREZOR_MANIFEST,
  WC_PROJECT_ID,
} from './constants';
import { isConfigObject, removeUnsafeConfigKeys } from './utils';

const ledgerWalletDappIdentifier =
  process.env.REACT_APP_LEDGER_WALLET_IDENTIFIER || '';
const ledgerWalletApiKey = process.env.REACT_APP_LEDGER_WALLET_API_KEY || '';

export function App() {
  const [searchParams] = useSearchParams();
  const configRef = useRef<WidgetConfig>();
  const configParam = searchParams.get('config');

  let config: WidgetConfig | undefined = undefined;

  if (!configRef.current) {
    if (!!configParam) {
      try {
        const parsedConfig: unknown = JSON.parse(configParam, (_, value) => {
          if (typeof value === 'string' && value[0] === '$') {
            return value.replace('$', '#');
          }
          return value;
        });
        if (!isConfigObject(parsedConfig)) {
          throw new Error('Widget config should be an object.');
        }
        config = removeUnsafeConfigKeys(parsedConfig);
      } catch (error) {
        console.error('Widget config param is invalid!', error);
      }
    } else {
      /*
       *TODO:
       *The assumption here is this object won't be created on iframe so we are on dev mode.
       *We should consider a more proper way.
       */

      config = {
        apiKey: '',
        walletConnectProjectId: WC_PROJECT_ID,
        trezorManifest: TREZOR_MANIFEST,
        tonConnect: { manifestUrl: TON_CONNECT_MANIFEST_URL },
        ...(ledgerWalletDappIdentifier && ledgerWalletApiKey
          ? {
              ledgerWallet: {
                dAppIdentifier: ledgerWalletDappIdentifier,
                apiKey: ledgerWalletApiKey,
              },
            }
          : {}),
        rpcUrls: RPC_URLS,
      };
    }
    if (!!config) {
      configRef.current = config;
    }
  }

  return (
    <Routes>
      <Route path="/*" element={<Widget config={configRef.current} />} />
    </Routes>
  );
}
