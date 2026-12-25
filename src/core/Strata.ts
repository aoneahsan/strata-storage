/**
 * Strata Storage - Main entry point
 * Zero-dependency universal storage solution
 */

import type { StorageAdapter, StorageChange, StorageValue } from '@/types';

import { AdapterRegistry } from './AdapterRegistry';
import { logger } from '@/utils/logger';
import { StorageError, StorageReadError } from '@/utils/errors';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.
import { TTLManager } from '@/features/ttl';

import { StrataTransfer } from './StrataTransfer';

/**
 * Main Strata class - unified storage interface
 */
export class Strata extends StrataTransfer {
  /**
   * Initialize Strata with available adapters. Idempotent — repeated calls
   * return the same in-flight/completed promise, so it is safe to call from a
   * framework Provider, from defineStorage(), or lazily on first operation.
   */
  async initialize(): Promise<void> {
    if (!this._readyPromise) {
      // On failure, clear the cached promise so a later call can retry instead
      // of permanently re-awaiting a rejected promise (e.g. a transient adapter
      // error during init should not brick the instance forever).
      this._readyPromise = this._performInitialization().catch((error) => {
        this._readyPromise = undefined;
        throw error;
      });
    }
    return this._readyPromise;
  }

  protected async _performInitialization(): Promise<void> {
    // Initialize every registered adapter that is available on this platform, so
    // multi-adapter operations (keys/clear/size/subscribe without an explicit
    // `storage`) span everything the user registered — not just the default.
    await this.initializeAdapters();

    // Pick the default adapter (first available in the configured preference order).
    this.selectDefaultAdapter();

    if (!this.defaultAdapter) {
      throw new StorageError(
        `No available storage adapters. Configured preference: ` +
          `${(this.config.defaultStorages ?? []).join(', ') || '(none)'}. ` +
          `Registered: ${this.registry.getNames().join(', ') || '(none)'}.`,
      );
    }

    // Initialize encryption if enabled
    if (this.config.encryption?.enabled) {
      const { EncryptionManager } = await import('@/features/encryption');
      this.encryptionManager = new EncryptionManager(this.config.encryption);
      if (!this.encryptionManager.isAvailable()) {
        logger.warn('Encryption enabled but Web Crypto API not available');
      }
    }

    // Initialize compression if enabled
    if (this.config.compression?.enabled) {
      const { CompressionManager } = await import('@/features/compression');
      this.compressionManager = new CompressionManager(this.config.compression);
    }

    // Initialize sync if enabled
    if (this.config.sync?.enabled) {
      const { SyncManager } = await import('@/features/sync');
      this.syncManager = new SyncManager(this.config.sync);
      await this.syncManager.initialize();

      // Apply changes received from other tabs/devices to the matching local
      // adapter so BroadcastChannel-only backends (memory/indexedDB/cache) stay
      // in sync, then let that adapter notify local subscribers.
      this.syncManager.subscribe((change) => {
        void this.applyRemoteChange(change);
      });
    }

    // Initialize TTL manager
    this.ttlManager = new TTLManager(this.config.ttl);

    // Set up periodic TTL cleanup across ALL initialized adapters (not just the
    // default), so expired items in every registered backend are reaped.
    if (this.config.ttl?.autoCleanup !== false) {
      const interval = this.config.ttl?.cleanupInterval ?? 60000;
      this._ttlCleanupTimer = setInterval(() => {
        void this.cleanupAllAdapters();
      }, interval);
      // See BaseAdapter.startTTLCleanup — a live interval must not keep a Node
      // process alive. No-op in browsers.
      (this._ttlCleanupTimer as { unref?: () => void }).unref?.();
    }

    // Start periodic auto-backup if configured
    if (this.config.autoBackup?.interval) {
      this.startAutoBackup();
    }

    // Mark as initialized
    this._initialized = true;
  }

  /**
   * Ensure the instance is initialized before an operation runs. This powers the
   * "create an instance and use it anywhere" pattern — callers never have to
   * await initialize() manually unless autoInitialize is explicitly disabled.
   */
  protected async ensureReady(): Promise<void> {
    if (this._initialized) return;
    if (this._readyPromise) {
      await this._readyPromise;
      return;
    }
    if (this.config.autoInitialize === false) {
      throw new StorageError(
        'Strata is not initialized. Call initialize() first (autoInitialize is disabled).',
      );
    }
    await this.initialize();
  }

  /**
   * Register a custom storage adapter
   * This allows external adapters to be registered after initialization
   *
   * @example
   * ```typescript
   * import { MyCustomAdapter } from './my-adapter';
   * storage.registerAdapter(new MyCustomAdapter());
   * ```
   */
  registerAdapter(adapter: StorageAdapter): void {
    this.registry.register(adapter);
    // 🔴 Apply the adapter's config NOW, not at initialize(). The synchronous
    // API is usable before initialization completes (selectAdapterSync falls
    // back to the registry), so a `prefix` applied only in the async
    // initialize() is silently absent for every setSync/getSync issued in that
    // window and the value lands at the bare key. That was ISSUE-08: the
    // adapter honoured `initialize({ prefix })` all along, and the config path
    // to it did not reach the sync path.
    this.applyAdapterConfig(adapter);
  }

  /**
   * Initialize and attach any registered adapters that are not yet active, then
   * re-pick the default adapter. Call this after `registerAdapter()` on an
   * already-initialized instance (e.g. `registerCapacitorAdapters()`), so the
   * newly registered adapters become available to multi-adapter operations
   * (keys/clear/size/subscribe) — not just to explicit `{ storage }` calls.
   */
  async refreshAdapters(): Promise<void> {
    if (!this._initialized) {
      await this.initialize();
      return;
    }
    await this.initializeAdapters();
    this.selectDefaultAdapter();
  }

  /**
   * Get the adapter registry (for advanced use cases)
   * @internal
   */
  getRegistry(): AdapterRegistry {
    return this.registry;
  }

  /**
   * Close all adapters
   */
  async close(): Promise<void> {
    if (this._autoBackupTimer) {
      clearInterval(this._autoBackupTimer);
      this._autoBackupTimer = undefined;
    }

    if (this._ttlCleanupTimer) {
      clearInterval(this._ttlCleanupTimer);
      this._ttlCleanupTimer = undefined;
    }

    for (const adapter of this.adapters.values()) {
      if (adapter.close) {
        await adapter.close();
      }
    }
    this.adapters.clear();

    // Clear encryption cache
    if (this.encryptionManager) {
      this.encryptionManager.clearCache();
    }

    // Close sync manager
    if (this.syncManager) {
      this.syncManager.close();
    }

    // Clear TTL manager
    if (this.ttlManager) {
      this.ttlManager.clear();
    }

    // Reset initialization state so the instance can be re-initialized after
    // close() (framework unmount/remount, test teardown, adapter swap).
    this.defaultAdapter = undefined;
    this._initialized = false;
    this._readyPromise = undefined;
  }

  /**
   * Apply a change received from another tab/device (via the sync manager) to
   * the matching local adapter, then let the adapter notify local subscribers.
   * Never re-broadcasts — prevents sync loops. localStorage propagates cross-tab
   * natively via the `storage` event and sessionStorage is per-tab, so both are
   * skipped here to avoid redundant re-writes.
   */
  // Run a TTL cleanup pass across every initialized adapter.
  protected async cleanupAllAdapters(): Promise<void> {
    if (!this.ttlManager) return;
    for (const adapter of this.adapters.values()) {
      try {
        await this.ttlManager.cleanup(
          () => adapter.keys(),
          // An unreadable entry has an unknown expiry: leave it, and finish the sweep.
          (key) =>
            adapter.get(key).catch((error: unknown) => {
              if (error instanceof StorageReadError) return null;
              throw error;
            }),
          (key) => adapter.remove(key),
        );
      } catch (error) {
        logger.debug(`TTL cleanup failed for adapter "${adapter.name}":`, error);
      }
    }
  }

  protected async applyRemoteChange(change: StorageChange): Promise<void> {
    if (change.source !== 'remote' || !change.key) return;

    // A full-clear broadcast arrives as a keyless ('*') change. Apply it to the
    // matching adapter so cleared state stays consistent cross-tab. Clearing the
    // adapter directly (not this.clear()) avoids re-broadcasting, so no loop.
    if (change.key === '*') {
      if (change.storage === 'localStorage' || change.storage === 'sessionStorage') return;
      const clearTarget = this.adapters.get(change.storage);
      if (clearTarget) {
        try {
          await clearTarget.clear();
        } catch (error) {
          logger.warn(`Failed to apply remote clear for "${change.storage}":`, error);
        }
      }
      return;
    }

    if (change.storage === 'localStorage' || change.storage === 'sessionStorage') return;

    const adapter = this.adapters.get(change.storage);
    if (!adapter) return;

    try {
      if (change.newValue === undefined || change.newValue === null) {
        await adapter.remove(change.key);
      } else {
        let incoming = change.newValue as StorageValue;
        // When a local value already exists for this key, apply the configured
        // conflict-resolution strategy (default 'latest' keeps the incoming
        // value, matching prior behavior; 'merge' / a custom resolver now take
        // effect instead of being silently ignored).
        if (this.syncManager) {
          const existing = await adapter.get(change.key);
          if (existing) {
            incoming = this.syncManager.resolveConflict([existing, incoming]) as StorageValue;
          }
        }
        await adapter.set(change.key, incoming);
      }
    } catch (error) {
      logger.warn(`Failed to apply remote sync change for "${change.key}":`, error);
    }
  }
}
