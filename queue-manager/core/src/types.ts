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

export interface Persistor {
  add(id: string, data: PersistedQueue): Promise<void>;
  update(id: string, data: Partial<PersistedQueue>): Promise<void>;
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
