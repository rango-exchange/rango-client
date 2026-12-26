import type { PersistedQueue, Persistor } from '@rango-dev/queue-manager-core';
import type { DBSchema, IDBPDatabase } from 'idb';

export const DB_NAME = 'queues-manager';
const OBJECT_STORE_NAME = 'queues';
const VERSION = 1;

interface Database extends DBSchema {
  queues: {
    value: PersistedQueue;
    key: string;
  };
}

/**
 * Stores queues in the browser's IndexedDB (`queues-manager` database).
 * The database is opened lazily on first use.
 */
export class IndexedDBPersistor implements Persistor {
  private db: Promise<IDBPDatabase<Database>> | undefined;

  // Inserts the queue, unless a record with the same id already exists.
  async add(id: string, data: PersistedQueue): Promise<void> {
    const db = await this.getDB();
    const queueRecord = await db.get(OBJECT_STORE_NAME, id);
    if (!queueRecord) {
      await db.add(OBJECT_STORE_NAME, data);
    }
  }

  // Merges into an existing record; does nothing if the record is missing.
  async update(id: string, data: Partial<PersistedQueue>): Promise<void> {
    try {
      const db = await this.getDB();
      const currentRecord = await db.get(OBJECT_STORE_NAME, id);
      if (!currentRecord) {
        return;
      }
      await db.put(OBJECT_STORE_NAME, {
        ...currentRecord,
        ...data,
      });
    } catch (e) {
      console.error("Couldn't persist the queue update.", e);
    }
  }

  async delete(id: string): Promise<void> {
    const db = await this.getDB();
    const currentRecord = await db.get(OBJECT_STORE_NAME, id);
    if (currentRecord) {
      await db.delete(OBJECT_STORE_NAME, id);
    }
  }

  async getAll(): Promise<PersistedQueue[]> {
    const db = await this.getDB();
    return db.getAll(OBJECT_STORE_NAME);
  }

  private async getDB(): Promise<IDBPDatabase<Database>> {
    if (!this.db) {
      this.db = import('idb')
        .then(async (idb) =>
          idb.openDB<Database>(DB_NAME, VERSION, {
            upgrade(db) {
              db.createObjectStore(OBJECT_STORE_NAME, { keyPath: 'id' });
            },
          })
        )
        .catch(() => {
          throw new Error("Couldn't load idb.");
        });
    }
    return this.db;
  }
}
