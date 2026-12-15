import type {
  QueuesManagerSwap,
  QueuesManagerSwapDetails,
  QueuesManagerSwapStep,
  QueuesManagerTransaction,
} from './queuesManagerSwaps.types';
import type {
  ExecutionFailure,
  ExecutionRecord,
  ExecutionTransaction,
  PersistedExecution,
  Transaction,
} from '@rango-dev/sdk';
import type {
  APIErrorCode,
  SwapStepTransaction,
  TransactionPrerequisite,
  TransactionPrerequisiteResult,
  TransactionPrerequisiteType,
} from 'rango-types';

import { Status } from '@rango-dev/queue-manager-core';
import { isAPIErrorCode, TransactionType } from 'rango-types';

import { HYPERLIQUID_SELECTED_WALLET_KEY } from '../../constants/wallets';

const SDK_QUEUE_NAME = 'sdk-swap';
const CANCEL_MESSAGE = 'Swap canceled by user.';
const INTERRUPTED_MESSAGE =
  'Swap was interrupted by an update. Check its transaction in the explorer.';
// Version 4 and variant 8 are fixed; every x is a random hex digit.
const UUID_V4_TEMPLATE = 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx';
// Two hex digits a byte, enough for the template's 30 x.
const UUID_RANDOM_BYTE_COUNT = 16;
const HEX_RADIX = 16;
const CHECK_HYPERLIQUID_TRANSACTION_STATUS_ACTION =
  'CHECK_HYPERLIQUID_TRANSACTION_STATUS';
const IN_FLIGHT_QUEUE_STATUSES: ReadonlySet<string> = new Set([
  Status.RUNNING,
  Status.PENDING,
  Status.BLOCKED,
]);

// The step's main transaction is the first of these that is set.
const MAIN_TRANSACTION_KEYS: readonly (keyof SwapStepTransaction)[] = [
  'evmTransaction',
  'cosmosTransaction',
  'solanaTransaction',
  'transferTransaction',
  'starknetTransaction',
  'tronTransaction',
  'tonTransaction',
  'suiTransaction',
  'xrplTransaction',
  'stellarTransaction',
  'hyperliquidTransaction',
];

// The Old approval flow's step transaction, which the SDK can't run.
const OLD_APPROVAL_FLOW_TRANSACTION_KEYS: readonly (keyof SwapStepTransaction)[] =
  [
    'evmApprovalTransaction',
    'starknetApprovalTransaction',
    'tronApprovalTransaction',
  ];

const REASON_CODE_BY_FAILURE_MESSAGE: ReadonlyMap<string, APIErrorCode> =
  new Map<string, APIErrorCode>([
    ['User rejected the transaction', 'USER_REJECT'],
    ['Create transaction failed in Rango Server', 'FETCH_TX_FAILED'],
    ['Transaction failed in blockchain', 'TX_FAIL'],
    ['Transaction is expired. Please try again.', 'TX_EXPIRED'],
    ['Approve transaction failed', 'INSUFFICIENT_APPROVE'],
    ['Not enough approval', 'INSUFFICIENT_APPROVE'],
    ['Insufficient approve, please try again.', 'INSUFFICIENT_APPROVE'],
    ['Error signing the transaction', 'CALL_WALLET_FAILED'],
    ['Error sending the transaction', 'SEND_TX_FAILED'],
    ['Approve transaction failed on chain.', 'CLIENT_UNEXPECTED_BEHAVIOUR'],
  ]);
const UNEXPECTED_ERROR_MESSAGE_PREFIX = 'Unexpected Error:';

// The SDK's own fetch-time checks, which it skips for a stored entry.
const KNOWN_TRANSACTION_TYPES: ReadonlySet<string> = new Set(
  Object.values(TransactionType)
);
const SUPPORTED_HYPERLIQUID_ACTION_TYPES: ReadonlySet<string> = new Set([
  'withdraw3',
  'usdSend',
]);
// A Prerequisite type that isn't a key is refused; a type rango-types adds fails to compile until it is listed.
const SUPPORTED_PREREQUISITE_TYPES = {
  EVM_APPROVE: true,
  TRON_APPROVE: true,
  XRPL_CHANGE_TRUSTLINE: true,
  STELLAR_CHANGE_TRUSTLINE: true,
} satisfies Readonly<Record<TransactionPrerequisiteType, true>>;

type EndedStatus = Status.SUCCESS | Status.FAILED | Status.CANCELED;

/*
 * Converts one swap the old queues-manager engine stored into a Persisted execution, or gives null when it is skipped.
 * Never throws: a stored value it can't read is skipped.
 */
export function convertQueuesManagerSwap(
  stored: unknown,
  now: number
): PersistedExecution | null {
  try {
    if (!isRecord(stored)) {
      return null;
    }
    if (stored.name !== 'swap' || !isQueuesManagerSwap(stored)) {
      return null;
    }
    return convertStoredQueuesManagerSwap(stored, now);
  } catch {
    return null;
  }
}

function convertStoredQueuesManagerSwap(
  queuesManagerSwap: QueuesManagerSwap,
  now: number
): PersistedExecution | null {
  const swapDetails = queuesManagerSwap.storage.swapDetails;
  const { steps } = swapDetails;
  const createdAt = findFirstFinite([
    queuesManagerSwap.createdAt,
    parseStoredTime(swapDetails.creationTime),
    now,
  ]);
  const firstUnfinishedStepIndex = steps.findIndex(
    (step) => step.status !== 'success'
  );
  const finishedSwapSteps =
    firstUnfinishedStepIndex === -1 ? steps.length : firstUnfinishedStepIndex;
  const isInFlight = IN_FLIGHT_QUEUE_STATUSES.has(queuesManagerSwap.status);

  const transactions = buildTransactionEntries(
    queuesManagerSwap,
    firstUnfinishedStepIndex,
    isInFlight
  );
  throwIfPrerequisiteEntryHasNoMainEntry(transactions);

  const isCanceled =
    queuesManagerSwap.status === Status.CANCELED ||
    swapDetails.extraMessage === CANCEL_MESSAGE;
  const hasSucceeded =
    queuesManagerSwap.status === Status.SUCCESS ||
    (isInFlight && firstUnfinishedStepIndex === -1);
  const hasFailed =
    queuesManagerSwap.status === Status.FAILED ||
    (isInFlight && swapDetails.status === 'failed');
  // Typed with `undefined`, since no unfinished step gives index -1.
  const firstUnfinishedStep: QueuesManagerSwapStep | undefined =
    steps[firstUnfinishedStepIndex];
  const isInterrupted =
    isInFlight &&
    firstUnfinishedStep !== undefined &&
    (isStepUnresumable(swapDetails, firstUnfinishedStep) ||
      isSignRequestedBeforePrerequisitesDone(
        transactions,
        firstUnfinishedStepIndex + 1
      ));

  let endedStatus: EndedStatus | null;
  let failure: ExecutionFailure | null;
  if (isCanceled) {
    endedStatus = Status.CANCELED;
    failure = {
      reasonCode: 'USER_CANCEL',
      message: CANCEL_MESSAGE,
      detail: null,
    };
  } else if (hasSucceeded) {
    endedStatus = Status.SUCCESS;
    failure = null;
  } else if (hasFailed) {
    endedStatus = Status.FAILED;
    failure = buildStoredFailure(swapDetails, firstUnfinishedStepIndex);
  } else if (!isInFlight) {
    return null;
  } else if (isInterrupted) {
    endedStatus = Status.FAILED;
    failure = {
      reasonCode: 'CLIENT_UNEXPECTED_BEHAVIOUR',
      message: INTERRUPTED_MESSAGE,
      detail: null,
    };
  } else {
    endedStatus = null;
    failure = null;
  }

  const storage: ExecutionRecord = {
    data: buildRoute(swapDetails),
    options: {
      transactionOptions: {
        slippage: swapDetails.settings.slippage,
        ...(swapDetails.settings.infiniteApprove === undefined
          ? {}
          : { infiniteApprove: swapDetails.settings.infiniteApprove }),
        validations: {
          balance: swapDetails.validateBalanceOrFee ?? true,
          fee: swapDetails.validateBalanceOrFee ?? true,
        },
      },
      swapMode: swapDetails.mode === 'refuel' ? 'refuel' : 'swap',
      ...buildDerivationPathsOption(swapDetails.wallets),
    },
    transactions,
    finishedSwapSteps,
    failure,
    finishedAt:
      endedStatus === null
        ? null
        : findFirstFinite([
            parseStoredTime(swapDetails.finishTime),
            findLatestExecutedTransactionTime(steps),
            createdAt,
          ]),
  };

  if (endedStatus !== null) {
    return {
      id: queuesManagerSwap.id,
      createdAt,
      name: SDK_QUEUE_NAME,
      status: endedStatus,
      tasks: [],
      state: { status: endedStatus, activeTaskIndex: 0, tasks: {} },
      storage,
    };
  }
  return {
    id: queuesManagerSwap.id,
    createdAt,
    name: SDK_QUEUE_NAME,
    status: Status.RUNNING,
    ...buildResumedTasksAndState(transactions, finishedSwapSteps + 1),
    storage,
  };
}

function buildDerivationPathsOption(
  wallets: QueuesManagerSwapDetails['wallets']
): Pick<ExecutionRecord['options'], 'derivationPaths'> {
  const derivationPaths: NonNullable<
    ExecutionRecord['options']['derivationPaths']
  > = {};
  for (const [selectedWalletKey, wallet] of Object.entries(wallets)) {
    if (hasDerivationPath(wallet)) {
      derivationPaths[selectedWalletKey] = wallet.derivationPath;
    }
  }
  return Object.keys(derivationPaths).length > 0 ? { derivationPaths } : {};
}

function hasDerivationPath(
  wallet: object
): wallet is { derivationPath: string } {
  return (
    'derivationPath' in wallet &&
    typeof wallet.derivationPath === 'string' &&
    wallet.derivationPath !== ''
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Checks only what the conversion can't do without; the old engine wrote the rest.
function isQueuesManagerSwap(
  stored: Record<string, unknown>
): stored is Record<string, unknown> & QueuesManagerSwap {
  if (typeof stored.id !== 'string' || typeof stored.status !== 'string') {
    return false;
  }
  const swapDetails = isRecord(stored.storage)
    ? stored.storage.swapDetails
    : null;
  if (!isRecord(swapDetails)) {
    return false;
  }
  if (swapDetails.requestId !== stored.id) {
    return false;
  }
  const { simulationResult, steps } = swapDetails;
  if (
    !isRecord(simulationResult) ||
    !Array.isArray(simulationResult.swaps) ||
    simulationResult.swaps.length === 0
  ) {
    return false;
  }
  if (!Array.isArray(steps) || !steps.every(isRecord)) {
    return false;
  }
  if (steps.length !== simulationResult.swaps.length) {
    return false;
  }
  if (!isRecord(swapDetails.wallets) || !isRecord(swapDetails.settings)) {
    return false;
  }
  return true;
}

function findFirstFinite(candidates: (number | null | undefined)[]): number {
  const finite = candidates.find(
    (candidate): candidate is number =>
      typeof candidate === 'number' && Number.isFinite(candidate)
  );
  if (finite === undefined) {
    throw new Error('No finite time.');
  }
  return finite;
}

// The old engine stored times as numeric strings; `Number` would read a missing one as 0.
function parseStoredTime(storedTime: string | null | undefined): number | null {
  return storedTime ? Number(storedTime) : null;
}

function findLatestExecutedTransactionTime(
  steps: QueuesManagerSwapStep[]
): number | null {
  const times = steps
    .map((step) => parseStoredTime(step.executedTransactionTime))
    .filter((time): time is number => time !== null && Number.isFinite(time));
  return times.length === 0 ? null : Math.max(...times);
}

function findMainTransaction(
  step: QueuesManagerSwapStep
): QueuesManagerTransaction | null {
  for (const key of MAIN_TRANSACTION_KEYS) {
    const mainTx = step[key];
    if (mainTx !== null && mainTx !== undefined) {
      return mainTx;
    }
  }
  return null;
}

function hasOldApprovalFlowTransaction(step: QueuesManagerSwapStep): boolean {
  return OLD_APPROVAL_FLOW_TRANSACTION_KEYS.some(
    (key) => step[key] !== null && step[key] !== undefined
  );
}

function buildTransaction(storedTx: QueuesManagerTransaction): Transaction {
  // A Hyperliquid transaction never has Prerequisites.
  if (storedTx.type === TransactionType.HYPERLIQUID) {
    return { ...storedTx, prerequisites: [] };
  }
  return { ...storedTx, prerequisites: storedTx.prerequisites ?? [] };
}

function buildRoute(
  swapDetails: QueuesManagerSwapDetails
): ExecutionRecord['data'] {
  const { simulationResult, wallets } = swapDetails;
  const firstSwap = simulationResult.swaps[0];
  const lastSwap = simulationResult.swaps[simulationResult.swaps.length - 1];
  // `isQueuesManagerSwap` already refused a swap without swaps.
  if (firstSwap === undefined || lastSwap === undefined) {
    throw new Error('No swaps.');
  }
  return {
    requestId: swapDetails.requestId,
    requestAmount: swapDetails.inputAmount,
    from: {
      blockchain: firstSwap.from.blockchain,
      address: firstSwap.from.address,
      symbol: firstSwap.from.symbol,
    },
    to: {
      blockchain: lastSwap.to.blockchain,
      address: lastSwap.to.address,
      symbol: lastSwap.to.symbol,
    },
    result: {
      outputAmount: simulationResult.outputAmount,
      resultType: simulationResult.resultType,
      swaps: simulationResult.swaps,
    },
    validationStatus: [],
    missingBlockchains: [],
    walletNotSupportingFromBlockchain: false,
    selectedWallets: Object.fromEntries(
      Object.entries(wallets).map(([selectedWalletKey, wallet]) => [
        selectedWalletKey,
        { address: wallet.address, walletId: wallet.walletType },
      ])
    ),
    slippage: swapDetails.settings.slippage,
  };
}

function buildTransactionEntries(
  queuesManagerSwap: QueuesManagerSwap,
  firstUnfinishedStepIndex: number,
  isInFlight: boolean
): ExecutionRecord['transactions'] {
  const swapDetails = queuesManagerSwap.storage.swapDetails;
  const activeTaskIndex = queuesManagerSwap.state?.activeTaskIndex;
  // Typed with `undefined`, since an index signature returns a value for any key.
  const activeTask: { action?: unknown } | undefined =
    typeof activeTaskIndex === 'number'
      ? queuesManagerSwap.tasks?.[activeTaskIndex]
      : undefined;
  const transactions: ExecutionRecord['transactions'] = {};
  swapDetails.steps.forEach((step, stepIndex) => {
    const storedMainTx = findMainTransaction(step);
    if (storedMainTx === null) {
      return;
    }
    const mainTx = buildTransaction(storedMainTx);
    const stepNumber = stepIndex + 1;
    const mainEntryId = `s${stepNumber}`;
    const isCurrentStep = stepIndex === firstUnfinishedStepIndex;
    const hash = step.executedTransactionId || null;

    mainTx.prerequisites.forEach((prerequisite, prerequisiteIndex) => {
      transactions[`${mainEntryId}.p${prerequisiteIndex}`] =
        buildPrerequisiteEntry(
          step,
          stepNumber,
          prerequisite,
          prerequisiteIndex
        );
    });

    const isPostedHyperliquidWithoutHash =
      isInFlight &&
      isCurrentStep &&
      hash === null &&
      mainTx.type === TransactionType.HYPERLIQUID &&
      activeTask?.action === CHECK_HYPERLIQUID_TRANSACTION_STATUS_ACTION;
    const hasProceededToSign =
      isCurrentStep &&
      typeof swapDetails.hasAlreadyProceededToSign === 'boolean';
    let status: ExecutionTransaction['execution']['status'];
    if (step.status === 'success') {
      status = 'completed';
    } else if (hash !== null || isPostedHyperliquidWithoutHash) {
      status = 'signed';
    } else if (hasProceededToSign) {
      status = 'sign_requested';
    } else {
      status = 'not_started';
    }
    const explorerUrl = (step.explorerUrl ?? []).map((link) => ({
      url: link.url,
      description: link.description ?? null,
    }));
    transactions[mainEntryId] = {
      data: { type: 'tx', value: mainTx },
      step: stepNumber,
      execution: {
        status,
        result: {
          walletResult: hash === null ? null : { hash },
          checkResult:
            hash === null && explorerUrl.length === 0
              ? null
              : {
                  outputAmount: step.outputAmount || null,
                  explorerUrl,
                  diagnosisUrl: step.diagnosisUrl ?? null,
                },
        },
      },
    };
  });
  return transactions;
}

/*
 * A step whose transaction the server replaced (`newTx`) is back at `created` with Prerequisite results from before. A
 * replacement comes only after the main transaction was signed, so every result is then `success` or `skipped`. A step
 * still running a Prerequisite (an XRPL trustline signed but not yet validated) is also `created`, but holds a `pending`
 * or `failed` result, and its results are current.
 */
function hasStalePrerequisiteResults(step: QueuesManagerSwapStep): boolean {
  return (
    step.status === 'created' &&
    (step.prerequisiteResults ?? []).every(
      (result) => result.status === 'success' || result.status === 'skipped'
    )
  );
}

// Found by index and type, not by position: the old engine stored results in the order they ran.
function buildPrerequisiteEntry(
  step: QueuesManagerSwapStep,
  stepNumber: number,
  prerequisite: TransactionPrerequisite,
  prerequisiteIndex: number
): ExecutionTransaction {
  // Typed with `undefined`, since `find` misses.
  const prerequisiteResult: TransactionPrerequisiteResult | undefined = (
    step.prerequisiteResults ?? []
  ).find(
    (result) =>
      result.prerequisiteIndex === prerequisiteIndex &&
      result.prerequisiteType === prerequisite.type
  );
  const prerequisiteHash =
    prerequisiteResult?.data?.executedTransactionHash ?? null;
  let status: ExecutionTransaction['execution']['status'];
  if (hasStalePrerequisiteResults(step)) {
    status = 'not_started';
  } else if (
    prerequisiteResult?.status === 'success' ||
    prerequisiteResult?.status === 'skipped'
  ) {
    status = 'completed';
  } else if (
    prerequisiteHash !== null &&
    (prerequisiteResult?.status === 'pending' ||
      prerequisiteResult?.status === 'failed')
  ) {
    status = 'signed';
  } else if (prerequisiteResult === undefined && step.status === 'success') {
    status = 'completed';
  } else {
    status = 'not_started';
  }
  return {
    data: { type: 'prerequisite', value: prerequisite },
    step: stepNumber,
    execution: {
      status,
      result: {
        walletResult:
          prerequisiteHash === null ? null : { hash: prerequisiteHash },
        checkResult: null,
      },
    },
  };
}

function throwIfPrerequisiteEntryHasNoMainEntry(
  transactions: ExecutionRecord['transactions']
): void {
  for (const transactionId of Object.keys(transactions)) {
    const mainEntryId = transactionId.split('.')[0] ?? transactionId;
    if (!Object.hasOwn(transactions, mainEntryId)) {
      throw new Error(`${transactionId} has no ${mainEntryId} entry.`);
    }
  }
}

/*
 * What the SDK would crash on once it resumes: it skips its fetch-time checks and reads the selected wallets for an
 * entry already stored.
 */
function isStepUnresumable(
  swapDetails: QueuesManagerSwapDetails,
  step: QueuesManagerSwapStep
): boolean {
  if (hasOldApprovalFlowTransaction(step)) {
    return true;
  }
  const storedMainTx = findMainTransaction(step);
  if (storedMainTx === null) {
    return false;
  }
  const mainTx = buildTransaction(storedMainTx);
  const requiredSelectedWalletKeys = [
    mainTx.type === TransactionType.HYPERLIQUID
      ? HYPERLIQUID_SELECTED_WALLET_KEY
      : mainTx.blockChain,
    ...mainTx.prerequisites.map((prerequisite) => prerequisite.blockChain),
  ];
  return (
    isTransactionUnsupported(mainTx) ||
    requiredSelectedWalletKeys.some(
      (selectedWalletKey) =>
        !Object.hasOwn(swapDetails.wallets, selectedWalletKey)
    )
  );
}

/*
 * A main entry at the sign prompt while one of its Prerequisites isn't done. The old engine never wrote this, but an
 * edited or foreign row can hold it. Resumed, the SDK would ask the wallet for the Prerequisite and then fail at once.
 */
function isSignRequestedBeforePrerequisitesDone(
  transactions: ExecutionRecord['transactions'],
  stepNumber: number
): boolean {
  const mainEntryId = `s${stepNumber}`;
  if (!Object.hasOwn(transactions, mainEntryId)) {
    return false;
  }
  if (transactions[mainEntryId]?.execution.status !== 'sign_requested') {
    return false;
  }
  return findPrerequisiteEntryIds(transactions, mainEntryId).some(
    (transactionId) =>
      transactions[transactionId]?.execution.status !== 'completed'
  );
}

function findPrerequisiteEntryIds(
  transactions: ExecutionRecord['transactions'],
  mainEntryId: string
): string[] {
  return Object.keys(transactions).filter((transactionId) =>
    transactionId.startsWith(`${mainEntryId}.p`)
  );
}

// The checks the SDK's fetch runs on a new transaction, copied.
function isTransactionUnsupported(mainTx: Transaction): boolean {
  if (
    mainTx.type === TransactionType.COSMOS ||
    !KNOWN_TRANSACTION_TYPES.has(mainTx.type)
  ) {
    return true;
  }
  if ('isApprovalTx' in mainTx && mainTx.isApprovalTx === true) {
    return true;
  }
  if (
    mainTx.type === TransactionType.XRPL &&
    mainTx.data.TransactionType !== 'Payment'
  ) {
    return true;
  }
  if (
    mainTx.type === TransactionType.HYPERLIQUID &&
    (!SUPPORTED_HYPERLIQUID_ACTION_TYPES.has(mainTx.action.type) ||
      !mainTx.message)
  ) {
    return true;
  }
  return mainTx.prerequisites.some(
    (prerequisite) =>
      !Object.hasOwn(SUPPORTED_PREREQUISITE_TYPES, prerequisite.type)
  );
}

/*
 * Builds a random v4 uuid, as core's task ids are. `crypto.randomUUID` exists only in secure contexts, so a page
 * served over plain HTTP would skip every resumed swap; `crypto.getRandomValues` exists in every context.
 */
function buildTaskId(): string {
  const randomHexDigits = Array.from(
    crypto.getRandomValues(new Uint8Array(UUID_RANDOM_BYTE_COUNT)),
    (byte) => byte.toString(HEX_RADIX).padStart(2, '0')
  )
    .join('')
    [Symbol.iterator]();
  return UUID_V4_TEMPLATE.replace(
    /x/g,
    () => randomHexDigits.next().value ?? '0'
  );
}

/*
 * Restarts the SDK's chain at the current step, laid out as its fetch builds it. The tasks before the first one not
 * done are SUCCESS, that one RUNNING and the rest PENDING, as a page closed mid-run leaves them.
 */
function buildResumedTasksAndState(
  transactions: ExecutionRecord['transactions'],
  currentStep: number
): Pick<PersistedExecution, 'tasks' | 'state'> {
  const mainEntryId = `s${currentStep}`;
  const entryIds = Object.hasOwn(transactions, mainEntryId)
    ? [...findPrerequisiteEntryIds(transactions, mainEntryId), mainEntryId]
    : [];
  const tasks: PersistedExecution['tasks'] = [
    { id: buildTaskId(), action: 'SDK_FETCH_TRANSACTION' },
    ...entryIds.map((transactionId) => ({
      id: buildTaskId(),
      action: 'SDK_EXECUTE_TRANSACTION',
      payload: { transactionId },
    })),
  ];
  // The fetch is done once the entries are stored.
  const firstEntryNotDoneIndex = entryIds.findIndex(
    (transactionId) =>
      transactions[transactionId]?.execution.status !== 'completed'
  );
  const activeTaskIndex =
    entryIds.length === 0 ? 0 : firstEntryNotDoneIndex + 1;
  const taskStates: PersistedExecution['state']['tasks'] = {};
  tasks.forEach((task, taskIndex) => {
    let status: Status;
    if (taskIndex < activeTaskIndex) {
      status = Status.SUCCESS;
    } else if (taskIndex === activeTaskIndex) {
      status = Status.RUNNING;
    } else {
      status = Status.PENDING;
    }
    taskStates[task.id] = { status, blockedFor: null };
  });
  return {
    tasks,
    state: { status: Status.RUNNING, activeTaskIndex, tasks: taskStates },
  };
}

function buildStoredFailure(
  swapDetails: QueuesManagerSwapDetails,
  firstUnfinishedStepIndex: number
): ExecutionFailure {
  const extraMessage = swapDetails.extraMessage ?? '';
  const { extraMessageErrorCode } = swapDetails;
  // Typed with `undefined`, since a step index past the end misses.
  const firstUnfinishedStep: QueuesManagerSwapStep | undefined =
    swapDetails.steps[firstUnfinishedStepIndex];
  const hasFailedBeforeAnyTransaction =
    firstUnfinishedStep !== undefined &&
    findMainTransaction(firstUnfinishedStep) === null &&
    !hasOldApprovalFlowTransaction(firstUnfinishedStep) &&
    !firstUnfinishedStep.executedTransactionId;
  let reasonCode: APIErrorCode;
  if (extraMessageErrorCode !== null && isAPIErrorCode(extraMessageErrorCode)) {
    reasonCode = extraMessageErrorCode;
  } else {
    reasonCode =
      REASON_CODE_BY_FAILURE_MESSAGE.get(extraMessage) ??
      (extraMessage.startsWith(UNEXPECTED_ERROR_MESSAGE_PREFIX)
        ? 'CLIENT_UNEXPECTED_BEHAVIOUR'
        : hasFailedBeforeAnyTransaction
        ? 'FETCH_TX_FAILED'
        : 'CLIENT_UNEXPECTED_BEHAVIOUR');
  }
  return {
    reasonCode,
    message: extraMessage || 'Swap failed.',
    detail: swapDetails.extraMessageDetail || null,
  };
}
