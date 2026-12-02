import type { AppWidgetConfig } from './providers';
import type { WidgetConfig } from '@rango-dev/widget-embedded';

import { Widget } from '@rango-dev/widget-embedded';
import React, { useMemo, useRef } from 'react';
import { Route, Routes, useSearchParams } from 'react-router-dom';

import { useBalances } from './balances';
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

  const balances = useBalances({
    apiKey:
      configRef.current?.apiKey || process.env.REACT_APP_RANGO_API_KEY || '',
    apiUrl: configRef.current?.apiUrl,
  });
  const widgetConfig = useMemo(
    () => configRef.current && { ...configRef.current, balances },
    [balances]
  );

  return (
    <Routes>
      <Route path="/*" element={<Widget config={widgetConfig} />} />
    </Routes>
  );
}
