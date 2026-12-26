import type { QueueID, QueueName } from './manager';
import type { QueueState, Task } from './queue';
import type Queue from './queue';

export enum Status {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  FAILED = 'FAILED',
  SUCCESS = 'SUCCESS',
  CANCELED = 'CANCELED',
  BLOCKED = 'BLOCKED',
}

export const SYNC_POLLING_INTERVAL = 5_000;

export type QueueStorage = Record<string, unknown>;

export type TaskPayload = Record<string, unknown>;

export type QueueType = Queue;

/** Where `Manager` stores its queues. Supplied by the host. */
export interface Persistor {
  /** Stores a new queue. If the id already exists, keeps the existing record. */
  add(id: string, data: PersistedQueue): Promise<void>;
  /**
   * Merges `data` into the record. Does nothing if the id is missing.
   * Must not reject.
   */
  update(id: string, data: Partial<PersistedQueue>): Promise<void>;
  /** Removes the record. Does nothing if the id is missing. */
  delete(id: string): Promise<void>;
  getAll(): Promise<PersistedQueue[]>;
}

export interface PersistedQueue {
  id: QueueID;
  createdAt: number;
  name: QueueName;
  status: Status;
  state: QueueState;
  tasks: Task[];
  storage: QueueStorage;
}
