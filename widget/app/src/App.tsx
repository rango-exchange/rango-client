import type { AppMode } from './ModeTabs';
import type { WidgetConfig } from '@rango-dev/widget-embedded';

import { Refuel, SwapModeContext, Widget } from '@rango-dev/widget-embedded';
import React, { useRef, useState } from 'react';
import { Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';

import {
  RPC_URLS,
  TON_CONNECT_MANIFEST_URL,
  TREZOR_MANIFEST,
  WC_PROJECT_ID,
} from './constants';
import {
  getMockMarket,
  getMockStocksMeta,
  STOCK_TICKERS,
  USDC_ARBITRUM,
} from './mocks/stocks';
import { ModeTabs } from './ModeTabs';
import { isConfigObject, removeUnsafeConfigKeys } from './utils';

const ledgerWalletDappIdentifier =
  process.env.REACT_APP_LEDGER_WALLET_IDENTIFIER || '';
const ledgerWalletApiKey = process.env.REACT_APP_LEDGER_WALLET_API_KEY || '';

const MODE_STORAGE_KEY = 'widget-app-mode';
const REFUEL_MODE = { swapMode: 'refuel', isMultiMode: false } as const;
const DEFAULT_TICKER = 'TSLA';

function readStoredMode(): AppMode {
  try {
    const mode = localStorage.getItem(MODE_STORAGE_KEY);
    if (mode === 'swap' || mode === 'refuel' || mode === 'stocks') {
      return mode;
    }
  } catch {
    // Storage is not available.
  }
  return 'swap';
}

function storeMode(mode: AppMode) {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Storage is not available.
  }
}

function StocksWidget(props: { config: WidgetConfig }) {
  const [ticker, setTicker] = useState(DEFAULT_TICKER);
  const [isMarketOpen, setIsMarketOpen] = useState(true);

  return (
    <>
      <div style={{ textAlign: 'center', fontFamily: 'sans-serif' }}>
        <label htmlFor="app-stocks-ticker">Ticker: </label>
        <select
          id="app-stocks-ticker"
          value={ticker}
          onChange={(event) => setTicker(event.target.value)}>
          {STOCK_TICKERS.map((item) => (
            <option key={item} id={`app-stocks-ticker-${item}`} value={item}>
              {item}
            </option>
          ))}
        </select>
        <label htmlFor="app-stocks-market-open" style={{ marginLeft: 16 }}>
          <input
            id="app-stocks-market-open"
            type="checkbox"
            checked={isMarketOpen}
            onChange={(event) => setIsMarketOpen(event.target.checked)}
          />{' '}
          Market open
        </label>
      </div>
      <Widget
        config={{
          ...props.config,
          from: { token: USDC_ARBITRUM },
          __UNSTABLE_OR_INTERNAL__: {
            ...props.config.__UNSTABLE_OR_INTERNAL__,
            stocks: {
              meta: getMockStocksMeta(ticker),
              ticker,
              market: getMockMarket(isMarketOpen),
            },
          },
        }}
      />
    </>
  );
}

function ModeWidget(props: { mode: AppMode; config: WidgetConfig }) {
  const { mode, config } = props;

  if (mode === 'refuel') {
    return (
      <SwapModeContext.Provider value={REFUEL_MODE}>
        <Refuel config={config} />
      </SwapModeContext.Provider>
    );
  }

  if (mode === 'stocks') {
    return <StocksWidget config={config} />;
  }

  return <Widget config={config} />;
}

export function App() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const configRef = useRef<WidgetConfig>();
  const configParam = searchParams.get('config');
  const [mode, setMode] = useState<AppMode>(readStoredMode);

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

  // Inside an iframe (config from the url), only the default widget is rendered.
  if (configParam) {
    return (
      <Routes>
        <Route path="/*" element={<Widget config={configRef.current} />} />
      </Routes>
    );
  }

  const handleModeChange = (nextMode: AppMode) => {
    storeMode(nextMode);
    setMode(nextMode);
    navigate('/');
  };

  return (
    <>
      <ModeTabs value={mode} onChange={handleModeChange} />
      <Routes>
        <Route
          path="/*"
          element={
            configRef.current ? (
              <ModeWidget key={mode} mode={mode} config={configRef.current} />
            ) : null
          }
        />
      </Routes>
    </>
  );
}
