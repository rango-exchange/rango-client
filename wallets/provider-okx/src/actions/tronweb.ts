import type { Context, FunctionWithContext } from '@hub3js/core';
import type { ProviderAPI, TronActions } from '@hub3js/tron';

type ReadActionName =
  | 'triggerConstantContract'
  | 'triggerSmartContract'
  | 'getUnconfirmedTransactionInfo';

/**
 * The TronWeb methods the read actions call. Wallets inject a full TronWeb, but
 * hub3 types only the signing half of it.
 */
type InjectedTronWebReads = {
  transactionBuilder: Pick<
    TronActions,
    'triggerConstantContract' | 'triggerSmartContract'
  >;
  trx: Pick<TronActions, 'getUnconfirmedTransactionInfo'>;
};

type ReadAction<K extends ReadActionName> = readonly [
  K,
  FunctionWithContext<TronActions[K], Context<TronActions>>
];

/**
 * The node reads the Tron namespace needs (the allowance and approve-building
 * actions call the first two), served by the wallet's injected TronWeb rather
 * than a node of our own.
 */
export function injectedTronWebReadActions(getInstance: () => ProviderAPI) {
  const tronWeb = () =>
    getInstance().tronWeb as ProviderAPI['tronWeb'] & InjectedTronWebReads;

  const triggerConstantContract: ReadAction<'triggerConstantContract'> = [
    'triggerConstantContract',
    async (_context, ...args) =>
      tronWeb().transactionBuilder.triggerConstantContract(...args),
  ];
  const triggerSmartContract: ReadAction<'triggerSmartContract'> = [
    'triggerSmartContract',
    async (_context, ...args) =>
      tronWeb().transactionBuilder.triggerSmartContract(...args),
  ];
  const getUnconfirmedTransactionInfo: ReadAction<'getUnconfirmedTransactionInfo'> =
    [
      'getUnconfirmedTransactionInfo',
      async (_context, ...args) =>
        tronWeb().trx.getUnconfirmedTransactionInfo(...args),
    ];

  return [
    triggerConstantContract,
    triggerSmartContract,
    getUnconfirmedTransactionInfo,
  ];
}
