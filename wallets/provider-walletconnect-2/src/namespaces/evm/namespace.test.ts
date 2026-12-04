import { JsonRpcProvider } from 'ethers';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { WalletConnectAdapter } from '../../adapter/adapter.js';
import { setAdapter } from '../../adapter/registry.js';

import { evm } from './namespace.js';

const BLOCK_NUMBER = 7n;
const RPC_BLOCK_NUMBER = '0x7';
const HASH =
  '0x1111111111111111111111111111111111111111111111111111111111111111';

function rpcReceipt(status: '0x1' | '0x0') {
  return {
    transactionHash: HASH,
    blockHash:
      '0x2222222222222222222222222222222222222222222222222222222222222222',
    blockNumber: RPC_BLOCK_NUMBER,
    transactionIndex: '0x0',
    from: '0x3333333333333333333333333333333333333333',
    to: '0x4444444444444444444444444444444444444444',
    cumulativeGasUsed: '0x5208',
    gasUsed: '0x5208',
    effectiveGasPrice: '0x1',
    contractAddress: null,
    logs: [],
    logsBloom: '0x00',
    type: '0x2',
    status,
  };
}

let send: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  const adapter = new WalletConnectAdapter({ projectId: 'project', meta: [] });
  vi.spyOn(adapter, 'resolveActiveChainReference').mockResolvedValue('1');
  setAdapter(adapter);
  send = vi.spyOn(JsonRpcProvider.prototype, 'send');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('walletconnect evm namespace transaction receipt', () => {
  test('throws a receipt not found error while the receipt is pending', async () => {
    send.mockResolvedValueOnce(null);

    await expect(evm.getTransactionReceipt({ hash: HASH })).rejects.toThrow(
      expect.objectContaining({ name: 'TransactionReceiptNotFoundError' })
    );
    expect(send).toBeCalledWith('eth_getTransactionReceipt', [HASH]);
  });

  test('returns a successful receipt once mined', async () => {
    send.mockResolvedValueOnce(rpcReceipt('0x1'));

    const receipt = await evm.getTransactionReceipt({ hash: HASH });

    expect(receipt.status).toBe('success');
    expect(receipt.blockNumber).toBe(BLOCK_NUMBER);
  });

  test('returns a reverted receipt when the transaction failed', async () => {
    send.mockResolvedValueOnce(rpcReceipt('0x0'));

    const receipt = await evm.getTransactionReceipt({ hash: HASH });

    expect(receipt.status).toBe('reverted');
  });
});
