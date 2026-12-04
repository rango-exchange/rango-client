import { afterEach, describe, expect, test, vi } from 'vitest';

import { tron } from './tron.js';

const TOKEN = '0x1111111111111111111111111111111111111111';
const OWNER = '0x2222222222222222222222222222222222222222';
const SPENDER = '0x3333333333333333333333333333333333333333';

function injectTronLink() {
  const tronWeb = {
    ready: true,
    defaultAddress: { base58: 'TOwner' },
    transactionBuilder: {
      triggerConstantContract: vi.fn(async () => ({
        result: { result: true },
        constant_result: [
          '000000000000000000000000000000000000000000000000000000000000002a',
        ],
      })),
      triggerSmartContract: vi.fn(async () => ({
        result: { result: true },
        transaction: { txID: 'approve-tx', raw_data: {}, raw_data_hex: '' },
      })),
    },
    trx: {
      getUnconfirmedTransactionInfo: vi.fn(async () => ({
        id: 'tx-id',
        blockNumber: 7,
      })),
    },
  };
  Object.assign(window, { tron: { isTronLink: true, tronWeb } });
  return tronWeb;
}

afterEach(() => {
  Reflect.deleteProperty(window, 'tron');
});

describe('tronlink tron namespace', () => {
  test('reads a trc-20 allowance through the injected tronweb', async () => {
    const tronWeb = injectTronLink();

    const allowance = await tron.getAllowance({
      token: TOKEN,
      owner: OWNER,
      spender: SPENDER,
    });

    expect(allowance).toBe('42');
    expect(tronWeb.transactionBuilder.triggerConstantContract).toBeCalledWith(
      '411111111111111111111111111111111111111111',
      'allowance(address,address)',
      {},
      [
        {
          type: 'address',
          value: '412222222222222222222222222222222222222222',
        },
        {
          type: 'address',
          value: '413333333333333333333333333333333333333333',
        },
      ],
      '412222222222222222222222222222222222222222'
    );
  });

  test('builds an approve transaction through the injected tronweb', async () => {
    const tronWeb = injectTronLink();

    const transaction = await tron.buildApproveTransaction({
      token: TOKEN,
      owner: OWNER,
      spender: SPENDER,
      amount: '100',
    });

    expect(transaction.txID).toBe('approve-tx');
    expect(tronWeb.transactionBuilder.triggerSmartContract).toBeCalledTimes(1);
  });

  test('reads unconfirmed transaction info through the injected tronweb', async () => {
    const tronWeb = injectTronLink();

    const info = await tron.getUnconfirmedTransactionInfo('tx-id');

    expect(info).toEqual({ id: 'tx-id', blockNumber: 7 });
    expect(tronWeb.trx.getUnconfirmedTransactionInfo).toBeCalledWith('tx-id');
  });
});
