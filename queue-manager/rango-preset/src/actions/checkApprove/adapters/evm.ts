import type {
  ApproveAdapter,
  ApprovePrerequisite,
  ApproveTransactionStatus,
} from '../types';
import type { EvmTransaction } from 'rango-sdk';

import { utils } from '@hub3js/evm';
import {
  EVM_APPROVE_TYPE,
  isEvmApprovePrerequisite,
  isEvmApprovePrerequisiteResult,
  TransactionType,
} from 'rango-types';
import { Ok } from 'ts-results';

export const evmApproveAdapter: ApproveAdapter<'evm', EvmTransaction> = {
  prerequisiteType: EVM_APPROVE_TYPE,
  namespaceKey: 'evm',
  signerTxType: TransactionType.EVM,

  isApprovePrerequisite: isEvmApprovePrerequisite,

  isApprovePrerequisiteResult: isEvmApprovePrerequisiteResult,

  // EVM approve calldata is encoded client-side; no node round-trip needed.
  buildApproveTransaction: async (prerequisite: ApprovePrerequisite) =>
    Promise.resolve(
      Ok<EvmTransaction>({
        type: TransactionType.EVM,
        blockChain: prerequisite.blockChain,
        prerequisites: [],
        isApprovalTx: true,
        from: prerequisite.wallet,
        to: prerequisite.token,
        data: utils.encodeApproveCallData(
          prerequisite.spender,
          prerequisite.amount
        ),
        value: null,
        nonce: null,
        gasLimit: null,
        gasPrice: null,
        maxPriorityFeePerGas: null,
        maxFeePerGas: null,
      })
    ),

  getTransactionStatus: async (
    namespace,
    executedTransactionHash
  ): Promise<ApproveTransactionStatus> => {
    try {
      const receipt = await namespace.getTransactionReceipt({
        hash: executedTransactionHash as `0x${string}`,
      });
      return receipt.status === 'success' ? 'success' : 'failed';
    } catch (error) {
      // hub3 evm 1.x throws (viem's) TransactionReceiptNotFoundError while the transaction is pending.
      if (
        error instanceof Error &&
        error.name === 'TransactionReceiptNotFoundError'
      ) {
        return 'pending';
      }
      throw error;
    }
  },
};
