import type { Context } from '@hub3js/core';
import type { AllowanceParams, EvmActions } from '@hub3js/evm';
import type { CaipAccount } from '@hub3js/std/types';

import { Hub3Error, NamespaceBuilder } from '@hub3js/core';
import { builders, CAIP_NAMESPACE } from '@hub3js/evm';
import * as commonBuilders from '@hub3js/std/builders';
import { standardizeAndThrowError } from '@hub3js/std/operators';
import { AccountId } from 'caip';
import { Contract } from 'ethers';
import {
  formatTransactionReceipt,
  type GetTransactionReceiptParameters,
  type RpcTransactionReceipt,
  type TransactionReceipt,
  TransactionReceiptNotFoundError,
} from 'viem';

import { ETHEREUM_CHAIN_ID, WALLET_ID } from '../constants.js';
import { setDerivationPath } from '../state.js';
import { getEthereumAccounts, getEvmRpcProvider } from '../utils.js';

const ERC20_ALLOWANCE_ABI = [
  'function allowance(address owner, address spender) view returns (uint256)',
];

const connect = builders
  .connect()
  .action(async function (_context, _chain, options) {
    if (!options?.derivationPath) {
      throw new Hub3Error(
        'PROVIDER_UNEXPECTED',
        'Derivation Path can not be empty.'
      );
    }

    setDerivationPath(options.derivationPath);

    const result = await getEthereumAccounts();

    const formatAccounts = result.accounts.map(
      (account) =>
        AccountId.format({
          address: account,
          chainId: {
            namespace: CAIP_NAMESPACE,
            reference: result.chainId,
          },
        }) as CaipAccount
    );

    return {
      accounts: formatAccounts,
      network: result.chainId,
    };
  })
  .or(standardizeAndThrowError)
  .build();

const disconnect = commonBuilders.disconnect<EvmActions>().build();

const getChainId = builders
  .getChainId()
  .action(() => ETHEREUM_CHAIN_ID)
  .build();

/*
 * Ledger injects no EIP-1193 provider, so these read actions talk to the shared
 * JSON-RPC provider directly rather than through the default hub3js/evm actions.
 */
const getAllowance = builders
  .getAllowance()
  .action(
    async (
      _context: Context<EvmActions>,
      params: AllowanceParams
    ): Promise<string> => {
      const token = new Contract(
        params.token,
        ERC20_ALLOWANCE_ABI,
        getEvmRpcProvider()
      );
      const currentAllowance: bigint = await token.allowance(
        params.owner,
        params.spender
      );
      return currentAllowance.toString();
    }
  )
  .build();

const getTransactionReceipt = builders
  .getTransactionReceipt()
  .action(
    async (
      _context: Context<EvmActions>,
      params: GetTransactionReceiptParameters
    ): Promise<TransactionReceipt> => {
      const receipt: RpcTransactionReceipt | null =
        await getEvmRpcProvider().send('eth_getTransactionReceipt', [
          params.hash,
        ]);
      // Mirrors viem's public action: a pending transaction has no receipt yet.
      if (!receipt) {
        throw new TransactionReceiptNotFoundError({ hash: params.hash });
      }
      return formatTransactionReceipt(receipt);
    }
  )
  .build();

const evm = new NamespaceBuilder<EvmActions>('EVM', WALLET_ID)
  .action(connect)
  .action(disconnect)
  .action(getChainId)
  .action(getAllowance)
  .action(getTransactionReceipt)
  .build();

export { evm };
