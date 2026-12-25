/**
 * One IndexedDB transaction, as `transaction()` hands it out
 */

import type { Transaction } from '@/types';
import { createDeferred } from '@/utils';
import { StorageError, TransactionError } from '@/utils/errors';

/**
 * IndexedDB transaction implementation
 */
export class IndexedDBTransaction implements Transaction {
  private store: IDBObjectStore;
  private txn: IDBTransaction;
  private committed = false;
  private aborted = false;

  constructor(store: IDBObjectStore, txn: IDBTransaction) {
    this.store = store;
    this.txn = txn;
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    if (this.aborted) throw new TransactionError('Transaction already aborted');

    const { promise, resolve, reject } = createDeferred<T | null>();
    const request = this.store.get(key);

    request.onsuccess = () => {
      const result = request.result;
      resolve(result ? (result.value?.value ?? result.value) : null);
    };

    request.onerror = () => reject(new StorageError(`Transaction get failed: ${request.error}`));

    return promise;
  }

  async set<T = unknown>(key: string, value: T): Promise<void> {
    if (this.aborted) throw new TransactionError('Transaction already aborted');

    const { promise, resolve, reject } = createDeferred<void>();
    const now = Date.now();

    const record = {
      key,
      value: {
        value,
        created: now,
        updated: now,
      },
      created: now,
      updated: now,
    };

    const request = this.store.put(record);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(new StorageError(`Transaction set failed: ${request.error}`));

    return promise;
  }

  async remove(key: string): Promise<void> {
    if (this.aborted) throw new TransactionError('Transaction already aborted');

    const { promise, resolve, reject } = createDeferred<void>();
    const request = this.store.delete(key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(new StorageError(`Transaction remove failed: ${request.error}`));

    return promise;
  }

  async commit(): Promise<void> {
    if (this.aborted) throw new TransactionError('Cannot commit aborted transaction');
    if (this.committed) throw new TransactionError('Transaction already committed');

    this.committed = true;
    // IndexedDB auto-commits when transaction completes
  }

  async rollback(): Promise<void> {
    if (this.committed) throw new TransactionError('Cannot rollback committed transaction');
    if (this.aborted) return;

    this.aborted = true;
    this.txn.abort();
  }
}
