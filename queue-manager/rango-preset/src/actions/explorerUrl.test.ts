import type { SwapActionTypes, SwapQueueContext, SwapStorage } from '../types';
import type { EvmActions } from '@hub3js/evm';
import type { ExecuterActions } from '@rango-dev/queue-manager-core';

import { createStore, NamespaceBuilder, ProviderBuilder } from '@hub3js/core';
import { TransactionType } from 'rango-types';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { checkStatus } from './checkStatus';
import { executeEvmTransaction } from './executeEvmTransaction';

vi.mock('../services', () => ({
  httpService: () => ({ checkStatus: async () => ({ status: 'success' }) }),
}));
vi.mock('../services/eventEmitter', () => ({ notifier: vi.fn() }));

const ADDRESS = '0x1111111111111111111111111111111111111111';
const WALLET = 'test-wallet';
const TX_URL = 'https://etherscan.io/tx';

/** Distinct per test: resolved transactions are remembered by their hash. */
let testId = 0;
let sentHash: string;
let onChainHash: string;

beforeEach(() => {
  testId++;
  sentHash = `0xaaaa${testId}`;
  onChainHash = `0xbbbb${testId}`;
});

function createActions(options: { resolvesHash: boolean }) {
  const builder = new NamespaceBuilder<EvmActions>('EVM', WALLET)
    .action('getChainId', async () => '0x1')
    .action('sendTransaction', async () => sentHash as `0x${string}`);
  if (options.resolvesHash) {
    builder.action(
      'resolveTransactionHash' as keyof EvmActions,
      (async () => onChainHash) as never
    );
  }
  const evm = builder.build();
  new ProviderBuilder(WALLET, { store: createStore() })
    .config('metadata', {
      name: 'Test Wallet',
      icon: 'https://example.com/icon.svg',
      extensions: { homepage: 'https://example.com' },
    })
    .add('evm', evm)
    .build()
    .init();
  const [, setState] = evm.state();
  setState('connected', true);
  setState('accounts', [`eip155:1:${ADDRESS}`]);
  setState('network', '0x1');

  const step = {
    id: 1,
    status: 'created',
    fromBlockchain: 'ETH',
    toBlockchain: 'ETH',
    explorerUrl: null as { url: string; description: string | null }[] | null,
    executedTransactionId: null as string | null,
    evmTransaction: {
      type: TransactionType.EVM,
      blockChain: 'ETH',
      isApprovalTx: false,
      from: ADDRESS,
      to: ADDRESS,
      data: '0x',
      value: '0',
    },
  };
  let storage = {
    swapDetails: {
      requestId: 'request',
      status: 'running',
      inputAmount: '1',
      wallets: { ETH: { walletType: WALLET, address: ADDRESS } },
      steps: [step],
    },
  } as unknown as SwapStorage;

  const actions = {
    getStorage: () => storage,
    setStorage: (next: SwapStorage) => {
      storage = next;
    },
    schedule: vi.fn(),
    next: vi.fn(),
    retry: vi.fn(),
    failed: vi.fn(),
    context: {
      _queue: { id: 'queue' },
      claimedBy: 'queue',
      resetClaimedBy: vi.fn(),
      meta: {
        blockchains: {
          ETH: {
            name: 'ETH',
            type: 'EVM',
            chainId: '0x1',
            info: { transactionUrl: `${TX_URL}/{txHash}` },
          },
        },
        evmBasedChains: [{ name: 'ETH', chainId: '0x1' }],
      },
      isMobileWallet: () => false,
      wallets: { blockchains: [] },
      state: () => ({ connected: true, accounts: [`ETH:${ADDRESS}`] }),
      hubProvider: () => ({ get: () => evm }),
    },
  } as unknown as ExecuterActions<
    SwapStorage,
    SwapActionTypes,
    SwapQueueContext
  >;

  return { actions, step };
}

vi.mock(
  './executeEvmTransaction/checkEnvironmentBeforeExecuteEvmTransaction',
  async () => {
    const { Ok } = await import('ts-results');
    return {
      checkEnvironmentBeforeExecuteEvmTransaction: async () => new Ok(true),
    };
  }
);

describe('explorer url of an EVM transaction', () => {
  test('is saved on signing when the wallet returns the on-chain hash', async () => {
    const { actions, step } = createActions({ resolvesHash: false });

    await executeEvmTransaction(actions);

    expect(step.executedTransactionId).toBe(sentHash);
    expect(step.explorerUrl).toEqual([
      { url: `${TX_URL}/${sentHash}`, description: 'Swap' },
    ]);
  });

  test('is only saved once a temporary hash is resolved', async () => {
    const { actions, step } = createActions({ resolvesHash: true });

    await executeEvmTransaction(actions);

    expect(step.executedTransactionId).toBe(sentHash);
    expect(step.explorerUrl).toBeNull();

    step.status = 'running';
    await checkStatus(actions);

    expect(step.executedTransactionId).toBe(onChainHash);
    expect(step.explorerUrl).toEqual([
      { url: `${TX_URL}/${onChainHash}`, description: 'Swap' },
    ]);
  });

  test('replaces a link an older version saved for a temporary hash', async () => {
    const { actions, step } = createActions({ resolvesHash: true });
    const otherLink = { url: `${TX_URL}/0xcccc`, description: 'Approve' };
    step.status = 'running';
    step.executedTransactionId = sentHash;
    step.explorerUrl = [
      otherLink,
      { url: `${TX_URL}/${sentHash}`, description: 'Swap' },
    ];

    await checkStatus(actions);

    expect(step.explorerUrl).toEqual([
      otherLink,
      { url: `${TX_URL}/${onChainHash}`, description: 'Swap' },
    ]);
  });
});
