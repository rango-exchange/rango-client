import type {
  PendingSwap,
  PendingSwapStep,
  SwapStepTransaction,
  TransactionPrerequisiteResult,
} from 'rango-types';

// A stored transaction as the old engine kept it: swaps from before Prerequisites have no `prerequisites` key.
type WithOptionalPrerequisites<T> = T extends { prerequisites: infer P }
  ? Omit<T, 'prerequisites'> & { prerequisites?: P }
  : never;

export type QueuesManagerTransaction = WithOptionalPrerequisites<
  NonNullable<SwapStepTransaction[keyof SwapStepTransaction]>
>;

/*
 * A step of a Queues-manager swap, with only the fields the converter reads. Swaps from the localStorage era lack some
 * keys, so those are optional.
 */
export type QueuesManagerSwapStep = Pick<
  PendingSwapStep,
  'status' | 'executedTransactionId' | 'outputAmount'
> & {
  diagnosisUrl?: PendingSwapStep['diagnosisUrl'];
  explorerUrl?: PendingSwapStep['explorerUrl'];
  executedTransactionTime?: PendingSwapStep['executedTransactionTime'];
  prerequisiteResults?: TransactionPrerequisiteResult[] | null;
} & {
  [K in keyof SwapStepTransaction]?: WithOptionalPrerequisites<
    NonNullable<SwapStepTransaction[K]>
  > | null;
};

// The swap details of a Queues-manager swap, with only the fields the converter reads.
export type QueuesManagerSwapDetails = Pick<
  PendingSwap,
  | 'creationTime'
  | 'finishTime'
  | 'requestId'
  | 'inputAmount'
  | 'status'
  | 'extraMessage'
  | 'extraMessageErrorCode'
  | 'extraMessageDetail'
  | 'wallets'
  | 'settings'
  | 'simulationResult'
  | 'hasAlreadyProceededToSign'
> & {
  mode?: PendingSwap['mode'] | null;
  validateBalanceOrFee?: boolean | null;
  steps: QueuesManagerSwapStep[];
};

// A Queues-manager swap as the old engine stored it in `'queues-manager'`, store `'queues'`.
export type QueuesManagerSwap = {
  id: string;
  // Missing on swaps from the localStorage era.
  createdAt?: number;
  name: 'swap';
  status: string;
  // Read only to find the old engine's active task.
  tasks?: { action?: unknown }[];
  state?: { activeTaskIndex?: unknown };
  storage: { swapDetails: QueuesManagerSwapDetails };
};
