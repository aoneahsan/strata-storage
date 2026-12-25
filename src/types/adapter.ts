/**
 * The contract a storage adapter fulfils
 */

import type {
  QueryCondition,
  StorageType,
  StorageValue,
  SubscriptionCallback,
  UnsubscribeFunction,
} from './values';

/**
 * Clear options
 */
export interface ClearOptions {
  /**
   * Pattern to match keys (glob or regex)
   */
  pattern?: string | RegExp;

  /**
   * Prefix to match keys (simple string prefix)
   */
  prefix?: string;

  /**
   * Tags to filter by
   */
  tags?: string[];

  /**
   * Only clear expired items
   */
  expiredOnly?: boolean;

  /**
   * Only clear items created before this time — a `Date` or epoch-milliseconds
   * timestamp. Combined conjunctively with the other filters.
   */
  olderThan?: Date | number;

  /**
   * Namespace to clear. Only keys within this namespace are affected.
   */
  namespace?: string;
}

/**
 * Size information
 */
export interface SizeInfo {
  /**
   * Total size in bytes
   */
  total: number;

  /**
   * Size by storage type
   */
  byStorage?: Record<StorageType, number>;

  /**
   * Size by individual key
   */
  byKey?: Record<string, number>;

  /**
   * Number of items
   */
  count: number;

  /**
   * Detailed breakdown
   */
  detailed?: {
    keys: number;
    values: number;
    metadata: number;
  };
}

/**
 * Storage adapter capabilities
 */
export interface StorageCapabilities {
  /**
   * Supports persistence across sessions
   */
  persistent: boolean;

  /**
   * Supports synchronous operations
   */
  synchronous: boolean;

  /**
   * Supports subscriptions/watching
   */
  observable: boolean;

  /**
   * Supports transactions
   */
  transactional: boolean;

  /**
   * Supports querying
   */
  queryable: boolean;

  /**
   * Maximum storage size (bytes, -1 for unlimited)
   */
  maxSize: number;

  /**
   * Supports binary data
   */
  binary: boolean;

  /**
   * Supports encryption
   */
  encrypted: boolean;

  /**
   * Cross-tab/window support
   */
  crossTab: boolean;
}

/**
 * Storage adapter interface - all adapters must implement this
 */
export interface StorageAdapter {
  /**
   * Adapter name
   */
  readonly name: StorageType;

  /**
   * Adapter capabilities
   */
  readonly capabilities: StorageCapabilities;

  /**
   * Check if adapter is available on current platform
   */
  isAvailable(): Promise<boolean>;

  /**
   * Initialize the adapter
   */
  initialize(config?: unknown): Promise<void>;

  /**
   * Get a value
   */
  get<T = unknown>(key: string): Promise<StorageValue<T> | null>;

  /**
   * Set a value
   */
  set<T = unknown>(key: string, value: StorageValue<T>): Promise<void>;

  /**
   * Remove a value
   */
  remove(key: string): Promise<void>;

  /**
   * Clear all or matching values
   */
  clear(options?: ClearOptions): Promise<void>;

  /**
   * Check if key exists
   */
  has(key: string): Promise<boolean>;

  /**
   * Get all keys
   */
  keys(pattern?: string | RegExp): Promise<string[]>;

  // --- Optional synchronous API ---------------------------------------------
  /**
   * Apply configuration synchronously, before any operation runs. Optional —
   * an adapter with no configurable fields omits it. Implementations do pure
   * assignment only: config that changes the physical key cannot wait for the
   * async `initialize()`, because the synchronous API is usable before it.
   */
  configure?(config?: unknown): void;

  /**
   * Whether this backend can serve a SYNCHRONOUS operation right now, without
   * awaiting anything. Optional; absence means "assume usable". Lets the sync
   * path honour `defaultStorages` as the ordered fallback list it reads as.
   */
  isAvailableSync?(): boolean;

  // Implemented only by sync-capable adapters (memory, localStorage,
  // sessionStorage, cookies, url). Absent on async-only backends (indexedDB,
  // cache, sqlite, filesystem, secure, preferences). `capabilities.synchronous`
  // reports whether these are available.

  /** Synchronous get — sync-capable adapters only. */
  getSync?<T = unknown>(key: string): StorageValue<T> | null;
  /** Synchronous set — sync-capable adapters only. */
  setSync?<T = unknown>(key: string, value: StorageValue<T>): void;
  /** Synchronous remove — sync-capable adapters only. */
  removeSync?(key: string): void;
  /**
   * Adopt ONE named foreign entry into `key` — localStorage/sessionStorage only.
   * See `Strata.importRawSync`.
   */
  importRawSync?(rawKey: string, key: string): StorageValue<string> | null;
  /** Synchronous existence check — sync-capable adapters only. */
  hasSync?(key: string): boolean;
  /** Synchronous keys — sync-capable adapters only. */
  keysSync?(pattern?: string | RegExp): string[];
  /** Synchronous clear — sync-capable adapters only. */
  clearSync?(options?: ClearOptions): void;

  /**
   * Get storage size
   */
  size(detailed?: boolean): Promise<SizeInfo>;

  /**
   * Subscribe to changes
   */
  subscribe(callback: SubscriptionCallback): UnsubscribeFunction;

  /**
   * Query values (if supported)
   */
  query?<T = unknown>(condition: QueryCondition): Promise<Array<{ key: string; value: T }>>;

  /**
   * Reclaim expired entries from the backend and return how many were removed.
   * Implemented by `BaseAdapter` (a per-key sweep); backends that filter expired
   * rows server-side (e.g. SQLite) override it with a single bulk delete. Used
   * by both the automatic TTL tick and `Strata.cleanupExpired()`.
   */
  cleanupExpired?(): Promise<number>;

  /**
   * Begin transaction (if supported)
   */
  transaction?(): Promise<Transaction>;

  /**
   * Close/cleanup adapter
   */
  close(): Promise<void>;
}

/**
 * Transaction interface for atomic operations
 */
export interface Transaction {
  /**
   * Get within transaction
   */
  get<T = unknown>(key: string): Promise<T | null>;

  /**
   * Set within transaction
   */
  set<T = unknown>(key: string, value: T): Promise<void>;

  /**
   * Remove within transaction
   */
  remove(key: string): Promise<void>;

  /**
   * Commit transaction
   */
  commit(): Promise<void>;

  /**
   * Rollback transaction
   */
  rollback(): Promise<void>;
}

/**
 * Adapter configuration type
 */
export interface AdapterConfig {
  /**
   * Adapter-specific configuration
   */
  [key: string]: unknown;
}
