import type { PersistedExecution } from '@rango-dev/sdk';

import { DB_NAME } from '@rango-dev/queue-manager-core';
import { openDB } from 'idb';

import { convertQueuesManagerSwap } from './convertQueuesManagerSwap';
import { QUEUES_MANAGER_STORE_NAME } from './queuesManagerSwaps.constants';

/*
 * Answers the Queues-manager swaps stored in `'queues-manager'`, each converted into a Persisted execution. Only reads:
 * never creates, writes or deletes `'queues-manager'`. Never rejects: an error answers `[]`.
 */
export async function getQueuesManagerSwapsAndConvertToPersistedExecutions(): Promise<
  PersistedExecution[]
> {
  let queuesManagerSwaps: unknown[];
  try {
    queuesManagerSwaps = await findQueuesManagerSwaps();
  } catch (error) {
    console.warn(
      `The swaps in '${DB_NAME}' could not be read, so the swap history starts without them.`,
      error
    );
    return [];
  }
  const now = Date.now();
  return queuesManagerSwaps
    .map((stored) => convertQueuesManagerSwap(stored, now))
    .filter((execution): execution is PersistedExecution => execution !== null);
}

async function findQueuesManagerSwaps(): Promise<unknown[]> {
  let isMissing = false;
  // Without a version, an existing database opens as it is; a missing one would be created, so that upgrade aborts.
  const database = await openDB(DB_NAME, undefined, {
    upgrade(_database, oldVersion, _newVersion, transaction): void {
      if (oldVersion === 0) {
        isMissing = true;
        transaction.done.catch(() => undefined);
        transaction.abort();
      }
    },
  }).catch((error: unknown) => {
    if (isMissing) {
      return null;
    }
    throw error;
  });
  if (database === null) {
    return [];
  }
  try {
    return await database.getAll(QUEUES_MANAGER_STORE_NAME);
  } finally {
    database.close();
  }
}
