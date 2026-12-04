import type { AppStoreState } from '../store/app';
import type { Token } from 'rango-sdk';
import type { ReactElement } from 'react';

import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach } from 'vitest';

import { createAppStore } from '../store/app';
import { AppStoreContext } from '../store/AppStore';
import { createTokenHash } from '../utils/meta';

import { BLOCKCHAINS, ETH, USDT } from './quoteMessageGoldens';

// Differs from the price the fees in `swap()` carry.
const ETH_USD_PRICE = 3000;

export const ETH_TOKEN = {
  ...ETH,
  decimals: 18,
  usdPrice: ETH_USD_PRICE,
} as unknown as Token;
export const USDT_TOKEN = {
  ...USDT,
  decimals: 6,
  usdPrice: 1,
} as unknown as Token;

export const ETH_WALLET = {
  chain: 'ETH',
  address: '0x1',
  walletType: 'metamask',
  selected: true,
} as unknown as AppStoreState['connectedWallets'][number];

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

/** Renders `ui` in a router and a real app store that has loaded its meta, with `state` on top. */
export function renderWithStores(
  ui: ReactElement,
  state: Partial<AppStoreState> = {}
) {
  const appStore = createAppStore();
  appStore.setState({
    fetchStatus: 'success',
    _blockchainsMapByName: new Map(
      BLOCKCHAINS.map((blockchain) => [blockchain.name, blockchain])
    ),
    _tokensMapByTokenHash: new Map(
      [ETH_TOKEN, USDT_TOKEN].map((token) => [createTokenHash(token), token])
    ),
    ...state,
  });
  const result = render(
    <MemoryRouter>
      <AppStoreContext.Provider value={appStore}>{ui}</AppStoreContext.Provider>
      <Location />
    </MemoryRouter>
  );
  return { ...result, appStore };
}
