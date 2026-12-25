/**
 * The same operations without awaiting, for stores that can answer at once
 */

import type {
  StorageAdapter,
  StorageOptions,
  StorageType,
  ClearOptions,
  StorageValue,
} from '@/types';

import { isValidKey, isValidValue } from '@/utils';
import { logger } from '@/utils/logger';
import { StorageError, ValidationError } from '@/utils/errors';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.

import { StrataContext } from './StrataContext';
import { StrataValues } from './StrataValues';

export abstract class StrataSyncAccess extends StrataValues {
  // ===========================================================================
  // Synchronous API
  //
  // Works only on sync-capable adapters (memory, localStorage, sessionStorage,
  // cookies, url). Throws a clear error on async-only backends (indexedDB,
  // cache, sqlite, filesystem, secure, preferences) and when encryption or
  // compression is requested (those are inherently async — use the async API).
  // No await is needed; the adapter lookup falls back to the registry so sync
  // calls work even before async initialize() has completed.
  // ===========================================================================

  /** Synchronous get. Throws on async-only backends and on encrypted/compressed values. */
  getSync<T = unknown>(key: string, options?: StorageOptions): T | null {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    const adapter = this.requireSyncAdapter(options?.storage);
    const value = adapter.getSync!(this.resolveKey(key, options)) as StorageValue<T> | null;
    if (!value) return null;
    if (value.encrypted || value.compressed) {
      throw new StorageError(
        `Cannot synchronously read encrypted/compressed key "${key}". Use the async get() instead.`,
      );
    }
    return value.value;
  }

  /**
   * Adopt ONE foreign entry, named by its exact physical key, into `key` and
   * delete the original — the migration path for data written by something other
   * than this library (a raw `localStorage.setItem`, a pre-strata zustand store).
   * `localStorage` / `sessionStorage` only; returns the adopted raw string, or
   * null when there was nothing to adopt or `key` already holds a value.
   *
   * @example
   * storage.importRawSync('app-theme', 'app-theme', { storage: 'localStorage' });
   */
  importRawSync(rawKey: string, key: string, options?: StorageOptions): string | null {
    if (!isValidKey(key) || !isValidKey(rawKey)) {
      throw new ValidationError('Invalid storage key', { key, rawKey });
    }
    const adapter = this.requireSyncAdapter(options?.storage);
    if (!adapter.importRawSync) {
      throw new StorageError(
        `Storage "${adapter.name}" cannot import foreign keys. Use localStorage or sessionStorage.`,
      );
    }
    return adapter.importRawSync(rawKey, this.resolveKey(key, options))?.value ?? null;
  }

  /** Synchronous set. Cannot encrypt or compress (those operations are async). */
  setSync<T = unknown>(key: string, value: T, options?: StorageOptions): void {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    if (!isValidValue(value)) {
      throw new ValidationError(
        'Invalid storage value: undefined, functions, and symbols cannot be stored',
        { key },
      );
    }
    if (options?.encrypt || options?.compress) {
      throw new StorageError(
        'Synchronous set cannot encrypt or compress (those operations are async). Use the async set() instead.',
      );
    }
    const adapter = this.requireSyncAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    const now = Date.now();
    const storageValue: StorageValue = {
      value,
      created: now,
      updated: now,
      expires: this.computeExpiration(options),
      tags: options?.tags,
      metadata: options?.metadata,
      encrypted: false,
      compressed: false,
    };
    adapter.setSync!(physicalKey, storageValue);
    if (this.syncManager) {
      this.syncManager.broadcast({
        type: 'set',
        key: physicalKey,
        value: storageValue,
        storage: adapter.name,
        timestamp: now,
      });
    }
  }

  /** Synchronous remove. */
  removeSync(key: string, options?: StorageOptions): void {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    const adapter = this.requireSyncAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    adapter.removeSync!(physicalKey);
    if (this.syncManager) {
      this.syncManager.broadcast({
        type: 'remove',
        key: physicalKey,
        storage: adapter.name,
        timestamp: Date.now(),
      });
    }
  }

  /** Synchronous existence check. */
  hasSync(key: string, options?: StorageOptions): boolean {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    return this.requireSyncAdapter(options?.storage).hasSync!(this.resolveKey(key, options));
  }

  /** Synchronous keys. With no `storage`, aggregates across sync-capable adapters. */
  keysSync(pattern?: string | RegExp, options?: StorageOptions): string[] {
    const ns = this.effectiveNamespace(options);
    if (options?.storage) {
      const adapter = this.requireSyncAdapter(options.storage);
      const raw = ns ? adapter.keysSync!() : adapter.keysSync!(pattern);
      return ns ? this.scopeAndStripKeys(raw, ns, pattern) : raw;
    }
    const all = new Set<string>();
    for (const adapter of this.syncCapableAdapters()) {
      try {
        for (const key of ns ? adapter.keysSync!() : adapter.keysSync!(pattern)) {
          all.add(key);
        }
      } catch (error) {
        // An adapter may be registered but unusable in this environment (e.g.
        // localStorage during SSR) — skipping it is expected, not a problem.
        logger.debug(`Synchronous keys: skipped unavailable adapter "${adapter.name}"`, error);
      }
    }
    const collected = Array.from(all);
    return ns ? this.scopeAndStripKeys(collected, ns, pattern) : collected;
  }

  /** Synchronous clear. With no `storage`, clears all sync-capable adapters. */
  clearSync(options?: ClearOptions & StorageOptions): void {
    const ns = this.effectiveNamespace(options);
    const olderThanTs =
      options?.olderThan !== undefined
        ? StrataContext.normalizeTimestamp(options.olderThan)
        : undefined;
    const needsInspection = !!(
      ns ||
      options?.prefix ||
      options?.pattern ||
      options?.tags ||
      options?.expiredOnly ||
      olderThanTs !== undefined
    );

    const adapters = options?.storage
      ? [this.requireSyncAdapter(options.storage)]
      : this.syncCapableAdapters();

    for (const adapter of adapters) {
      try {
        if (!needsInspection) {
          adapter.clearSync!();
          // Propagate the full clear cross-tab (see clear()). Only full clears
          // broadcast; localStorage/sessionStorage are skipped on receive.
          if (this.syncManager) {
            this.syncManager.broadcast({
              type: 'clear',
              storage: adapter.name,
              timestamp: Date.now(),
            });
          }
          continue;
        }
        const scopedPrefix = ns
          ? `${this.namespacePrefix(ns)}${options?.prefix ?? ''}`
          : options?.prefix;
        for (const physicalKey of adapter.keysSync!()) {
          if (ns && !physicalKey.startsWith(this.namespacePrefix(ns))) continue;
          if (scopedPrefix && !physicalKey.startsWith(scopedPrefix)) continue;
          if (
            options?.pattern &&
            this.filterKeysByPattern([physicalKey], options.pattern).length === 0
          )
            continue;
          if (options?.tags || options?.expiredOnly || olderThanTs !== undefined) {
            const value = adapter.getSync!(physicalKey);
            if (
              options?.tags &&
              (!value?.tags || !options.tags.some((tag) => value.tags?.includes(tag)))
            )
              continue;
            if (options?.expiredOnly && (!value || !this.isItemExpired(value))) continue;
            if (olderThanTs !== undefined && (!value || value.created >= olderThanTs)) continue;
          }
          adapter.removeSync!(physicalKey);
        }
      } catch (error) {
        logger.debug(`Synchronous clear: skipped unavailable adapter "${adapter.name}"`, error);
      }
    }
  }

  // Resolve a single sync-capable adapter or throw a clear, actionable error.
  protected requireSyncAdapter(storage?: StorageType | StorageType[]): StorageAdapter {
    const adapter = this.selectAdapterSync(storage);
    if (!adapter.capabilities.synchronous || !adapter.getSync) {
      throw new StorageError(
        `Storage "${adapter.name}" does not support synchronous operations. Use the async API, ` +
          `or target a sync-capable adapter (memory, localStorage, sessionStorage, cookies, url).`,
      );
    }
    return adapter;
  }

  // Synchronous adapter lookup — falls back to the registry so sync operations
  // work even before async initialize() has completed.
  protected selectAdapterSync(storage?: StorageType | StorageType[]): StorageAdapter {
    // An explicitly named storage is honoured as asked — the caller chose it, and
    // a hard error naming it is more useful than a silent substitution.
    if (storage) {
      const names = Array.isArray(storage) ? storage : [storage];
      for (const name of names) {
        const adapter = this.adapters.get(name) ?? this.registry.get(name);
        if (adapter) return adapter;
        if (name === 'secure' && names.length > 1) this.assertSecureFallbackAllowed();
      }
      throw new StorageError(`No adapter registered for storage type(s): ${names.join(', ')}`);
    }

    if (this.defaultAdapter && StrataSyncAccess.isUsableSync(this.defaultAdapter)) {
      return this.defaultAdapter;
    }

    // 🔴 `defaultStorages` reads as an ordered fallback list, so honour it as
    // one HERE too. It previously guarded only the async path: with
    // localStorage unavailable (SSR, private mode, a blocked cookie policy),
    // `defineStorage({ defaultStorages: ['localStorage','memory'] }).setSync()`
    // still selected localStorage and threw SerializationError rather than
    // falling through to memory, which is the whole point of listing memory.
    const preferred = this.config.defaultStorages ?? [];
    for (const name of preferred) {
      const adapter = this.adapters.get(name) ?? this.registry.get(name);
      if (adapter && StrataSyncAccess.isUsableSync(adapter)) return adapter;
      if (name === 'secure') {
        this.assertSecureFallbackAllowed('it has no synchronous API (use the async methods)');
      }
    }

    for (const adapter of this.registry.getAll().values()) {
      if (StrataSyncAccess.isUsableSync(adapter)) return adapter;
    }

    // Nothing usable: fall back to the previous behaviour so the caller gets the
    // adapter's own specific error rather than a vague one from here.
    if (this.defaultAdapter) return this.defaultAdapter;
    const first = this.registry.getAll().values().next().value;
    if (first) return first;
    throw new StorageError('No storage adapter registered for synchronous operation.');
  }

  /**
   * Whether an adapter can serve a synchronous operation right now. An adapter
   * with no `isAvailableSync` is assumed usable — absence of a probe is not
   * evidence of unavailability.
   */
  protected static isUsableSync(adapter: StorageAdapter): boolean {
    if (!adapter.capabilities.synchronous || !adapter.getSync) return false;
    if (!adapter.isAvailableSync) return true;
    try {
      return adapter.isAvailableSync();
    } catch {
      return false;
    }
  }

  // All sync-capable adapters (initialized set, or the registry before init).
  protected syncCapableAdapters(): StorageAdapter[] {
    const source =
      this.adapters.size > 0 ? this.adapters.values() : this.registry.getAll().values();
    const result: StorageAdapter[] = [];
    for (const adapter of source) {
      if (adapter.capabilities.synchronous && adapter.keysSync && adapter.clearSync) {
        result.push(adapter);
      }
    }
    return result;
  }

  // Compute an expiration timestamp from options without requiring the TTL
  // manager (which only exists after initialize()).
  protected computeExpiration(options?: StorageOptions): number | undefined {
    if (this.ttlManager) return this.ttlManager.calculateExpiration(options);
    // Pre-init fallback: mirror TTLManager.calculateExpiration's precedence
    // (expireAt > expireAfter > ttl > defaultTTL) and past-guarding, so a write
    // issued before initialize() expires identically to one issued after.
    if (options?.expireAt !== undefined) {
      const t = options.expireAt instanceof Date ? options.expireAt.getTime() : options.expireAt;
      return t > Date.now() ? t : undefined;
    }
    if (options?.expireAfter !== undefined) {
      const t =
        options.expireAfter instanceof Date ? options.expireAfter.getTime() : options.expireAfter;
      return t > Date.now() ? t : undefined;
    }
    if (typeof options?.ttl === 'number') return Date.now() + options.ttl;
    if (this.config.ttl?.defaultTTL) return Date.now() + this.config.ttl.defaultTTL;
    return undefined;
  }
}
