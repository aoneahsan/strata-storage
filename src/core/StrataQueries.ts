/**
 * Queries, size, subscriptions, capabilities and expiry
 */

import type {
  StorageOptions,
  StorageType,
  SizeInfo,
  SubscriptionCallback,
  UnsubscribeFunction,
  QueryCondition,
  QueryOptions,
  StorageCapabilities,
} from '@/types';

import { isValidKey, getObjectSize } from '@/utils';
import { logger } from '@/utils/logger';
import { StorageError, EncryptionError } from '@/utils/errors';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.

import { StrataSyncAccess } from './StrataSyncAccess';

export abstract class StrataQueries extends StrataSyncAccess {
  /**
   * Get storage size information
   */
  async size(detailed?: boolean, options?: StorageOptions): Promise<SizeInfo> {
    await this.ensureReady();
    const ns = this.effectiveNamespace(options);
    let total = 0;
    let count = 0;
    const byStorage: Record<string, number> = {};
    const allByKey: Record<string, number> = {};

    for (const [type, adapter] of this.adapters.entries()) {
      if (!ns) {
        const sizeInfo = await adapter.size(detailed);
        total += sizeInfo.total;
        count += sizeInfo.count;
        byStorage[type] = sizeInfo.total;

        // Aggregate byKey data if detailed
        if (detailed && sizeInfo.byKey) {
          for (const [key, size] of Object.entries(sizeInfo.byKey)) {
            allByKey[key] = (allByKey[key] || 0) + size;
          }
        }
        continue;
      }

      let storageTotal = 0;
      const prefix = this.namespacePrefix(ns);
      for (const physicalKey of await adapter.keys()) {
        if (!physicalKey.startsWith(prefix)) continue;
        const value = await adapter.get(physicalKey);
        if (!value) continue;

        const logicalKey = physicalKey.slice(prefix.length);
        const keySize = logicalKey.length * 2;
        const valueSize = getObjectSize(value);
        const entrySize = keySize + valueSize;

        total += entrySize;
        storageTotal += entrySize;
        count++;

        if (detailed) {
          allByKey[logicalKey] = (allByKey[logicalKey] || 0) + entrySize;
        }
      }
      byStorage[type] = storageTotal;
    }

    const result: SizeInfo = {
      total,
      count,
      byStorage: byStorage as Record<StorageType, number>,
    };

    if (detailed) {
      result.byKey = allByKey;
    }

    return result;
  }

  /**
   * Subscribe to storage changes
   */
  subscribe(callback: SubscriptionCallback, options?: StorageOptions): UnsubscribeFunction {
    let cancelled = false;
    const unsubscribers: UnsubscribeFunction[] = [];

    // When namespaced, only forward changes for keys this namespace owns and
    // present the logical (un-prefixed) key to the subscriber.
    const ns = this.effectiveNamespace(options);
    const effectiveCallback: SubscriptionCallback = ns
      ? (change) => {
          if (change.key === '*') {
            callback(change);
            return;
          }
          const prefix = this.namespacePrefix(ns);
          if (!change.key.startsWith(prefix)) return;
          callback({ ...change, key: change.key.slice(prefix.length) });
        }
      : callback;

    const attach = (): void => {
      if (cancelled) return;
      const explicit = options?.storage !== undefined;
      const targets = explicit
        ? [this.adapters.get(options.storage as StorageType)]
        : Array.from(this.adapters.values());

      for (const adapter of targets) {
        if (!adapter?.subscribe) continue;

        // 🔴 Skip backends that cannot observe rather than letting the first one
        // abort the fan-out. `BaseAdapter.subscribe` throws NotSupportedError
        // when `capabilities.observable` is false — true for indexedDB, cookies
        // and cache, ALL of which the default registration includes — so the
        // documented options-less "hear every adapter" form threw on every
        // default instance and took application boot down with it.
        //
        // An observer that hears fewer backends is the correct outcome of "hear
        // every adapter" when some cannot speak. When the caller named ONE
        // backend explicitly they get told, because silence is not what they
        // asked for.
        if (!adapter.capabilities.observable) {
          if (explicit) {
            logger.warn(
              `subscribe: storage "${adapter.name}" does not support change events, so this ` +
                `subscription will never fire. Target an observable backend ` +
                `(memory, localStorage, sessionStorage, url).`,
            );
          } else {
            logger.debug(`subscribe: skipping non-observable adapter "${adapter.name}".`);
          }
          continue;
        }

        // A custom adapter may still refuse despite advertising the capability;
        // one that does must not cost the caller every other subscription.
        try {
          unsubscribers.push(adapter.subscribe(effectiveCallback));
        } catch (error) {
          logger.debug(`subscribe: adapter "${adapter.name}" refused to attach:`, error);
        }
      }
    };

    // Attach now if ready; otherwise once initialization completes — so a
    // subscription created before initialization still receives changes.
    if (this._initialized) {
      attach();
    } else {
      void this.ensureReady()
        .then(attach)
        .catch(() => {
          /* init errors surface through operations, not subscriptions */
        });
    }

    // Return a function that unsubscribes from all (even if attach ran later).
    return () => {
      cancelled = true;
      while (unsubscribers.length > 0) {
        unsubscribers.pop()?.();
      }
    };
  }

  /**
   * Query storage (if supported)
   */
  async query<T = unknown>(
    condition: QueryCondition,
    options?: StorageOptions & QueryOptions,
  ): Promise<Array<{ key: string; value: T }>> {
    const adapter = await this.selectAdapter(options?.storage);
    const ns = this.effectiveNamespace(options);
    const rawKeys = await adapter.keys();

    // Query decoded values, not adapter-level stored wrappers. This keeps
    // query() behavior aligned with get(), including namespace scoping, TTL,
    // integrity repair, decryption, and decompression.
    const decoded: Array<{ key: string; value: T }> = [];
    for (const physicalKey of rawKeys) {
      if (ns && !physicalKey.startsWith(this.namespacePrefix(ns))) continue;
      const logicalKey = ns ? physicalKey.slice(this.namespacePrefix(ns).length) : physicalKey;
      if (!isValidKey(logicalKey)) continue;
      const value = await this.get<T>(logicalKey, options);
      if (value === null) continue;
      if (this.queryEngine.matches(value, condition)) {
        decoded.push({ key: logicalKey, value });
      }
    }

    return this.applyQueryOptions(decoded, options);
  }

  /** Apply QueryOptions (sort → skip → limit → select) to decoded query results. */
  protected applyQueryOptions<T>(
    items: Array<{ key: string; value: T }>,
    options?: QueryOptions,
  ): Array<{ key: string; value: T }> {
    let result = items;

    if (options?.sort) {
      const spec =
        typeof options.sort === 'string'
          ? { [options.sort]: 1 as const }
          : (options.sort as Record<string, 1 | -1>);
      // Sort by fields of the stored value (prefix paths so the engine reads
      // `item.value.<field>`).
      const sortBy = Object.fromEntries(
        Object.entries(spec).map(([field, dir]) => [`value.${field}`, dir]),
      );
      result = this.queryEngine.sort(result, sortBy as Record<string, 1 | -1>);
    }

    if (typeof options?.skip === 'number' && options.skip > 0) {
      result = result.slice(options.skip);
    }

    if (typeof options?.limit === 'number') {
      result = result.slice(0, Math.max(0, options.limit));
    }

    if (options?.select && options.select.length > 0) {
      const projection: Record<string, 1> = {};
      for (const field of options.select) projection[field] = 1;
      result = result.map((item) => ({
        key: item.key,
        value: this.queryEngine.project(item.value, projection) as T,
      }));
    }

    return result;
  }

  /**
   * Get available storage types
   */
  getAvailableStorageTypes(): StorageType[] {
    return Array.from(this.adapters.keys());
  }

  /**
   * Get adapter capabilities
   */
  getCapabilities(
    storage?: StorageType,
  ): StorageCapabilities | Record<string, StorageCapabilities> {
    if (storage) {
      const adapter = this.adapters.get(storage);
      return adapter ? adapter.capabilities : ({} as StorageCapabilities);
    }

    // Return capabilities of all adapters
    const capabilities: Record<string, StorageCapabilities> = {};
    for (const [type, adapter] of this.adapters.entries()) {
      capabilities[type] = adapter.capabilities;
    }
    return capabilities;
  }

  /**
   * Generate a secure password for encryption
   */
  generatePassword(length?: number): string {
    if (!this.encryptionManager) {
      throw new EncryptionError('Encryption not initialized');
    }
    return this.encryptionManager.generatePassword(length);
  }

  /**
   * Hash data using SHA-256
   */
  async hash(data: string): Promise<string> {
    if (!this.encryptionManager) {
      throw new EncryptionError('Encryption not initialized');
    }
    return this.encryptionManager.hash(data);
  }

  /**
   * Get TTL (time to live) for a key
   */
  async getTTL(key: string, options?: StorageOptions): Promise<number | null> {
    if (!this.ttlManager) return null;

    const adapter = await this.selectAdapter(options?.storage);
    const value = await adapter.get(this.resolveKey(key, options));

    if (!value) return null;
    return this.ttlManager.getTimeToLive(value);
  }

  /**
   * Extend TTL for a key
   */
  async extendTTL(key: string, extension: number, options?: StorageOptions): Promise<void> {
    if (!this.ttlManager) {
      throw new StorageError('TTL manager not initialized');
    }

    const adapter = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    const value = await adapter.get(physicalKey);

    if (!value) {
      throw new StorageError(`Key ${key} not found`);
    }

    const updated = this.ttlManager.extendTTL(value, extension);
    await adapter.set(physicalKey, updated);
  }

  /**
   * Make a key persistent (remove TTL)
   */
  async persist(key: string, options?: StorageOptions): Promise<void> {
    if (!this.ttlManager) {
      throw new StorageError('TTL manager not initialized');
    }

    const adapter = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    const value = await adapter.get(physicalKey);

    if (!value) {
      throw new StorageError(`Key ${key} not found`);
    }

    const persisted = this.ttlManager.persist(value);
    await adapter.set(physicalKey, persisted);
  }

  /**
   * Get items expiring within a time window
   */
  async getExpiring(
    timeWindow: number,
    options?: StorageOptions,
  ): Promise<Array<{ key: string; expiresIn: number }>> {
    if (!this.ttlManager) return [];

    const adapter = await this.selectAdapter(options?.storage);
    const ns = this.effectiveNamespace(options);
    const items = await this.ttlManager.getExpiring(
      timeWindow,
      () => adapter.keys(),
      (physicalKey) => adapter.get(physicalKey),
    );

    return ns
      ? items
          .filter((item) => item.key.startsWith(this.namespacePrefix(ns)))
          .map((item) => ({ ...item, key: item.key.slice(this.namespacePrefix(ns).length) }))
      : items;
  }

  /**
   * Manually trigger TTL cleanup
   */
  async cleanupExpired(options?: StorageOptions): Promise<number> {
    if (!this.ttlManager) return 0;

    const adapter = await this.selectAdapter(options?.storage);

    // SQLite filters expired rows in SQL, so its keys() no longer surfaces them
    // — the per-key sweep below would reclaim nothing. Delegate to the adapter's
    // own bulk reclamation (one DELETE), matching what the automatic TTL tick
    // does. Reclamation here is backend-wide (not namespace-scoped), consistent
    // with that tick.
    if (adapter.name === 'sqlite' && typeof adapter.cleanupExpired === 'function') {
      return adapter.cleanupExpired();
    }

    const ns = this.effectiveNamespace(options);
    const expired = await this.ttlManager.cleanup(
      async () => {
        const keys = await adapter.keys();
        return ns ? keys.filter((key) => key.startsWith(this.namespacePrefix(ns))) : keys;
      },
      (physicalKey) => adapter.get(physicalKey),
      (physicalKey) => adapter.remove(physicalKey),
    );

    return expired.length;
  }
}
