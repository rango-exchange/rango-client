import type { AppWidgetConfig } from './providers';
import type { WidgetConfig } from '@rango-dev/widget-embedded';

import { Widget, WidgetProvider } from '@rango-dev/widget-embedded';
import React, { useMemo, useRef } from 'react';
import { Route, Routes, useSearchParams } from 'react-router-dom';

import { BalancesUpdater, createBalancesStore, useBalances } from './balances';
import {
  TON_CONNECT_MANIFEST_URL,
  TREZOR_MANIFEST,
  WC_PROJECT_ID,
} from './constants';
import { toWidgetConfig } from './providers';

export function App() {
  const [searchParams] = useSearchParams();
  const configRef = useRef<WidgetConfig>();
  const configParam = searchParams.get('config');

  let config: AppWidgetConfig | undefined = undefined;

  if (!configRef.current) {
    if (!!configParam) {
      try {
        config = JSON.parse(configParam, (_, value) => {
          if (typeof value === 'string' && value[0] === '$') {
            return value.replace('$', '#');
          }
          return value;
        });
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
      };
    }
    if (!!config) {
      // Read once: providers hold state and must not be recreated.
      configRef.current = toWidgetConfig(config);
    }
  }

  const apiKey =
    configRef.current?.apiKey || process.env.REACT_APP_RANGO_API_KEY || '';
  const apiUrl = configRef.current?.apiUrl;
  const balancesStore = useMemo(
    () => createBalancesStore({ apiKey, apiUrl }),
    [apiKey, apiUrl]
  );
  const balances = useBalances(balancesStore);
  const widgetConfig = useMemo(
    () => configRef.current && { ...configRef.current, balances },
    [balances]
  );
  // Created once, so new balances only re-render the provider, not the widget.
  const routes = useMemo(
    () => (
      <Routes>
        <Route
          path="/*"
          element={
            <Widget
              config={
                configRef.current && {
                  ...configRef.current,
                  externalWallets: true,
                }
              }
            />
          }
        />
      </Routes>
    ),
    []
  );

  if (!widgetConfig) {
    return (
      <Routes>
        <Route path="/*" element={<Widget />} />
      </Routes>
    );
  }

  // The provider is outside `Widget` so the balances updater can read the widget's state.
  return (
    <WidgetProvider config={widgetConfig}>
      <BalancesUpdater store={balancesStore} />
      {routes}
    </WidgetProvider>
  );
}
