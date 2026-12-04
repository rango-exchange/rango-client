import type { Asset } from 'rango-sdk';

import { RangoClient } from '@rango-dev/sdk';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { stubSdkTransport } from '../test-utils/sdkTransport';

/*
 * These tests only check the client's transport config, so they need no wallets.
 * The real `getWallet` pulls in every hub3 adapter and `configs` pulls in the wallet utils (UI, ethers);
 * loading those graphs after `vi.resetModules()` times out under the full parallel run.
 */
vi.mock('./sdkWallets', () => ({ getWallet: vi.fn() }));
vi.mock('../utils/wallets', () => ({ areTokensEqual: vi.fn() }));

const ETH: Asset = { blockchain: 'ETH', symbol: 'ETH', address: null };
const USDT: Asset = {
  blockchain: 'ETH',
  symbol: 'USDT',
  address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
};

async function loadModules() {
  const configs = await import('../utils/configs');
  const httpService = await import('./httpService');
  return { ...configs, ...httpService };
}

async function sendQuotesRequest(client: RangoClient) {
  await client.quotes(ETH, USDT, '1').catch(() => undefined);
}

beforeEach(() => {
  vi.resetModules();
});

describe('sdk()', () => {
  test('creates one shared client on first use, with the configured api key and base url', async () => {
    const sent = await stubSdkTransport(() => ({ results: [] }));
    const { sdk, setConfig } = await loadModules();
    setConfig('API_KEY', 'configured-key');
    setConfig('BASE_URL', 'https://api.example.test');

    const client = sdk();
    await sendQuotesRequest(client);

    expect(client).toBeInstanceOf(RangoClient);
    expect(sdk()).toBe(client);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.baseURL).toBe('https://api.example.test');
    expect(sent[0]?.url).toBe('/routing/bests?apiKey=configured-key');
  });

  test('uses the default rango api when no base url is configured', async () => {
    const sent = await stubSdkTransport(() => ({ results: [] }));
    const { sdk, setConfig } = await loadModules();
    setConfig('API_KEY', 'configured-key');

    await sendQuotesRequest(sdk());

    expect(sent[0]?.baseURL).toBe('https://api.rango.exchange');
  });
});
