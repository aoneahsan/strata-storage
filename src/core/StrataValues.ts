/**
 * Reading and writing values: get, set, remove, has, clear and keys
 */

import type { StorageOptions, ClearOptions, StorageValue } from '@/types';

import { isValidKey, isValidValue } from '@/utils';
import { logger } from '@/utils/logger';
import { EncryptionError, IntegrityError, ValidationError } from '@/utils/errors';
import { computeChecksum, verifyChecksum } from '@/features/integrity';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.
import type { EncryptedData } from '@/features/encryption';
import type { CompressedData } from '@/features/compression';

import { StrataContext } from './StrataContext';
import { StrataMirror } from './StrataMirror';

export abstract class StrataValues extends StrataMirror {
  /**
   * Get a value from storage
   *
   * @param key - The key to retrieve
   * @param options - Storage options
   * @param options.storage - Specific storage type to use (e.g., 'localStorage', 'indexedDB')
   * @param options.decrypt - Whether to decrypt the value (default: auto-detect)
   * @param options.encryptionPassword - Password for decryption (uses config password if not provided)
   * @returns The stored value or null if not found
   * @throws {StorageError} If the storage adapter is not available
   * @throws {EncryptionError} If decryption fails
   *
   * @example
   * ```typescript
   * // Simple get
   * const value = await storage.get('myKey');
   *
   * // Get from specific storage
   * const value = await storage.get('myKey', { storage: 'indexedDB' });
   *
   * // Get encrypted value
   * const value = await storage.get('secure-key', {
   *   encryptionPassword: 'myPassword'
   * });
   * ```
   */
  async get<T = unknown>(key: string, options?: StorageOptions): Promise<T | null> {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    const adapter = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    const value = await adapter.get<T>(physicalKey);

    if (!value) return null;

    // Handle TTL
    if (this.ttlManager && this.ttlManager.isExpired(value)) {
      await adapter.remove(physicalKey);
      return null;
    }

    // Update sliding TTL — honored per-call (`options.sliding`) or via the
    // instance default (`config.ttl.slidingTTL`).
    const shouldSlide = options?.sliding ?? this.config.ttl?.slidingTTL;
    if (shouldSlide && value.expires && this.ttlManager) {
      const updatedValue = this.ttlManager.updateExpiration(value, { ...options, sliding: true });
      if (updatedValue !== value) {
        await adapter.set(physicalKey, updatedValue);
      }
    }

    // Verify integrity; on corruption, try mirror read-repair, then honor the
    // ignoreCorruption option, else surface a typed IntegrityError.
    if (value.checksum && !verifyChecksum(value.value, value.checksum)) {
      const repaired = await this.repairFromMirror<T>(key, options);
      if (repaired !== undefined) return repaired;
      if (options?.ignoreCorruption) return null;
      throw new IntegrityError(`Integrity check failed for key "${key}" (data may be corrupted)`, {
        key,
        storage: adapter.name,
      });
    }

    // Decode through the shared pipeline: decrypt first, then decompress (the
    // write path is compress -> encrypt, so the read path must reverse it).
    return this.decodeStoredValue<T>(value, key, options);
  }

  /**
   * Reverse the write-time transform pipeline on a stored wrapper: decrypt (if
   * encrypted) and then decompress (if compressed). Shared by get() and query()
   * so query results are decoded identically to direct reads. Returns the raw
   * encrypted payload when `skipDecryption` is set.
   */
  protected async decodeStoredValue<T>(
    value: StorageValue,
    key: string,
    options?: StorageOptions,
  ): Promise<T | null> {
    let payload: unknown = value.value;

    if (value.encrypted && this.encryptionManager) {
      if (options?.skipDecryption) {
        return payload as T;
      }
      try {
        const password = options?.encryptionPassword || this.config.encryption?.password;
        if (!password) {
          throw new EncryptionError('Encrypted value requires password for decryption');
        }
        payload = await this.encryptionManager.decrypt(payload as EncryptedData, password);
      } catch (error) {
        if (options?.ignoreDecryptionErrors) {
          logger.warn(`Failed to decrypt key ${key}:`, error);
          return null;
        }
        throw error;
      }
    }

    if (value.compressed && this.compressionManager) {
      return this.compressionManager.decompress<T>(payload as CompressedData);
    }

    return payload as T;
  }

  /**
   * Set a value in storage
   *
   * @param key - The key to store under
   * @param value - The value to store (can be any serializable type)
   * @param options - Storage options
   * @param options.storage - Specific storage type to use
   * @param options.encrypt - Whether to encrypt the value
   * @param options.encryptionPassword - Password for encryption
   * @param options.compress - Whether to compress the value
   * @param options.ttl - Time-to-live in milliseconds
   * @param options.tags - Tags for categorization
   * @param options.metadata - Additional metadata to store
   * @throws {StorageError} If the storage adapter is not available
   * @throws {EncryptionError} If encryption fails
   *
   * @example
   * ```typescript
   * // Simple set
   * await storage.set('myKey', 'myValue');
   *
   * // Set with TTL (expires in 1 hour)
   * await storage.set('tempKey', data, { ttl: 3600000 });
   *
   * // Set with encryption and compression
   * await storage.set('secure-key', sensitiveData, {
   *   encrypt: true,
   *   compress: true,
   *   encryptionPassword: 'myPassword'
   * });
   *
   * // Set with metadata
   * await storage.set('user-123', userData, {
   *   tags: ['user', 'active'],
   *   metadata: { version: 2, source: 'api' }
   * });
   * ```
   */
  async set<T = unknown>(key: string, value: T, options?: StorageOptions): Promise<void> {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    if (!isValidValue(value)) {
      throw new ValidationError(
        'Invalid storage value: undefined, functions, and symbols cannot be stored',
        { key },
      );
    }
    const adapter = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    const now = Date.now();

    let processedValue: unknown = value;
    let compressed = false;

    // Handle compression if needed
    const shouldCompress = options?.compress ?? this.config.compression?.enabled;

    if (shouldCompress && this.compressionManager) {
      const compressedResult = await this.compressionManager.compress(processedValue);
      if (this.compressionManager.isCompressedData(compressedResult)) {
        processedValue = compressedResult;
        compressed = true;
      }
    }

    // Handle encryption if needed. Encrypt whatever `processedValue` currently
    // holds — the compressed payload when compression ran — so the transforms
    // compose as compress-then-encrypt and the `compressed` flag stays truthful.
    const shouldEncrypt = options?.encrypt ?? this.config.encryption?.enabled;
    let encrypted = false;

    if (shouldEncrypt && this.encryptionManager) {
      const password = options?.encryptionPassword || this.config.encryption?.password;
      if (!password) {
        throw new EncryptionError('Encryption enabled but no password provided');
      }
      processedValue = await this.encryptionManager.encrypt(processedValue, password);
      encrypted = true;
    }

    const storageValue: StorageValue = {
      value: processedValue,
      created: now,
      updated: now,
      expires: this.ttlManager ? this.ttlManager.calculateExpiration(options) : undefined,
      tags: options?.tags,
      metadata: options?.metadata,
      encrypted: encrypted,
      compressed: compressed,
    };

    // Integrity checksum over the stored (processed) value, when enabled.
    if (this.config.integrity || options?.verify) {
      storageValue.checksum = computeChecksum(processedValue);
    }

    await adapter.set(physicalKey, storageValue);

    // Durable write: read back and verify, retrying on mismatch.
    if (this.config.durableWrites || options?.durable) {
      await this.verifyDurableWrite(adapter, physicalKey, storageValue);
    }

    // Mirror the write to any configured backup adapters.
    await this.mirrorWrite(physicalKey, storageValue, adapter.name);

    // Broadcast change for sync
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

  /**
   * Remove a value from storage
   *
   * @param key - The key to remove
   * @param options - Storage options
   * @param options.storage - Specific storage type to use
   * @throws {StorageError} If the storage adapter is not available
   *
   * @example
   * ```typescript
   * // Remove from default storage
   * await storage.remove('myKey');
   *
   * // Remove from specific storage
   * await storage.remove('myKey', { storage: 'cookies' });
   * ```
   */
  async remove(key: string, options?: StorageOptions): Promise<void> {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    const adapter = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    await adapter.remove(physicalKey);

    // Mirror the removal to any configured backup adapters.
    await this.mirrorRemove(physicalKey, adapter.name);

    // Broadcast removal for sync
    if (this.syncManager) {
      this.syncManager.broadcast({
        type: 'remove',
        key: physicalKey,
        storage: adapter.name,
        timestamp: Date.now(),
      });
    }
  }

  /**
   * Check if a key exists in storage
   *
   * @param key - The key to check
   * @param options - Storage options
   * @param options.storage - Specific storage type to check
   * @returns True if the key exists, false otherwise
   * @throws {StorageError} If the storage adapter is not available
   *
   * @example
   * ```typescript
   * // Check in default storage
   * const exists = await storage.has('myKey');
   *
   * // Check in specific storage
   * const exists = await storage.has('myKey', { storage: 'sessionStorage' });
   * ```
   */
  async has(key: string, options?: StorageOptions): Promise<boolean> {
    if (!isValidKey(key)) {
      throw new ValidationError('Invalid storage key', { key });
    }
    const adapter = await this.selectAdapter(options?.storage);
    return adapter.has(this.resolveKey(key, options));
  }

  /**
   * Clear storage
   *
   * @param options - Clear options
   * @param options.storage - Specific storage to clear (clears all if not specified)
   * @param options.prefix - Only clear keys with this prefix
   * @param options.tags - Only clear items with these tags
   * @param options.olderThan - Only clear items older than this date
   * @throws {StorageError} If the storage adapter is not available
   *
   * @example
   * ```typescript
   * // Clear all storage
   * await storage.clear();
   *
   * // Clear specific storage
   * await storage.clear({ storage: 'localStorage' });
   *
   * // Clear by prefix
   * await storage.clear({ prefix: 'temp-' });
   *
   * // Clear old items
   * const yesterday = Date.now() - 86400000;
   * await storage.clear({ olderThan: yesterday });
   * ```
   */
  async clear(options?: ClearOptions & StorageOptions): Promise<void> {
    await this.ensureReady();
    const adapters = options?.storage
      ? [await this.selectAdapter(options.storage)]
      : Array.from(this.adapters.values());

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

    for (const adapter of adapters) {
      // Fast path: an unfiltered, un-namespaced clear wipes the whole adapter.
      if (!needsInspection) {
        await adapter.clear();
        // Propagate the full clear cross-tab so other tabs converge, matching
        // the set/remove broadcasts. ONLY full clears broadcast — a filtered or
        // namespaced clear must not wipe the whole adapter elsewhere.
        // localStorage/sessionStorage propagate natively and are skipped on the
        // receiving side; applyRemoteChange clears the adapter directly (no
        // re-broadcast), so there is no sync loop.
        if (this.syncManager) {
          this.syncManager.broadcast({
            type: 'clear',
            storage: adapter.name,
            timestamp: Date.now(),
          });
        }
        continue;
      }

      // `expiredOnly` with no other narrowing filter: delegate to the adapter's
      // bulk expired-reclamation when it has one (SQLite reaps in a single
      // DELETE). The key-inspection loop below cannot reach expired rows on
      // backends whose keys() already filters them out (SQLite filters in SQL),
      // so without this it would be a silent no-op there.
      if (
        options?.expiredOnly &&
        !ns &&
        !options?.prefix &&
        !options?.pattern &&
        !options?.tags &&
        olderThanTs === undefined &&
        typeof adapter.cleanupExpired === 'function'
      ) {
        await adapter.cleanupExpired();
        continue;
      }

      // Filtered/namespaced clear: inspect keys and remove only the matches.
      const scopedPrefix = ns
        ? `${this.namespacePrefix(ns)}${options?.prefix ?? ''}`
        : options?.prefix;
      for (const physicalKey of await adapter.keys()) {
        if (ns && !physicalKey.startsWith(this.namespacePrefix(ns))) continue;
        if (scopedPrefix && !physicalKey.startsWith(scopedPrefix)) continue;
        if (
          options?.pattern &&
          this.filterKeysByPattern([physicalKey], options.pattern).length === 0
        )
          continue;

        if (options?.tags || options?.expiredOnly || olderThanTs !== undefined) {
          const value = await adapter.get(physicalKey);
          if (
            options?.tags &&
            (!value?.tags || !options.tags.some((tag) => value.tags?.includes(tag)))
          )
            continue;
          if (options?.expiredOnly && (!value || !this.isItemExpired(value))) continue;
          if (olderThanTs !== undefined && (!value || value.created >= olderThanTs)) continue;
        }

        await adapter.remove(physicalKey);
      }
    }
  }

  /**
   * Get all keys from storage
   *
   * @param pattern - Optional pattern to filter keys (string prefix or RegExp)
   * @param options - Storage options
   * @param options.storage - Specific storage to get keys from (gets from all if not specified)
   * @returns Array of matching keys
   * @throws {StorageError} If the storage adapter is not available
   *
   * @example
   * ```typescript
   * // Get all keys
   * const keys = await storage.keys();
   *
   * // Get keys with prefix
   * const userKeys = await storage.keys('user-');
   *
   * // Get keys with regex pattern
   * const tempKeys = await storage.keys(/^temp-.*$/);
   *
   * // Get keys from specific storage
   * const localKeys = await storage.keys(null, { storage: 'localStorage' });
   * ```
   */
  async keys(pattern?: string | RegExp, options?: StorageOptions): Promise<string[]> {
    await this.ensureReady();
    const ns = this.effectiveNamespace(options);

    if (options?.storage) {
      const adapter = await this.selectAdapter(options.storage);
      // When namespaced, fetch all physical keys and strip/scope ourselves;
      // otherwise let the adapter apply the pattern directly.
      const raw = ns ? await adapter.keys() : await adapter.keys(pattern);
      return ns ? this.scopeAndStripKeys(raw, ns, pattern) : raw;
    }

    // Get keys from all adapters and deduplicate
    const allKeys = new Set<string>();
    for (const adapter of this.adapters.values()) {
      const raw = ns ? await adapter.keys() : await adapter.keys(pattern);
      for (const key of raw) allKeys.add(key);
    }

    const collected = Array.from(allKeys);
    return ns ? this.scopeAndStripKeys(collected, ns, pattern) : collected;
  }
}
