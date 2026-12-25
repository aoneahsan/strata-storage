/**
 * Stored values, the options that go with them, and changes
 */

import type { StorageAdapter } from './adapter';

/**
 * Supported storage types across all platforms
 */
export type StorageType =
  | 'memory'
  | 'localStorage'
  | 'sessionStorage'
  | 'indexedDB'
  | 'cookies'
  | 'cache'
  | 'url'
  | 'preferences'
  | 'sqlite'
  | 'filesystem'
  | 'secure'
  | 'firestore'
  | 'realtime';

/**
 * Platform types
 */
export type Platform = 'web' | 'ios' | 'android' | 'node' | 'auto';

/**
 * Options for storage operations
 */
export interface StorageOptions {
  /**
   * Storage type to use (overrides default)
   */
  storage?: StorageType | StorageType[];

  /**
   * Enable encryption for this operation
   */
  encrypt?: boolean;

  /**
   * Password for encryption/decryption
   */
  encryptionPassword?: string;

  /**
   * Skip decryption when reading encrypted values
   */
  skipDecryption?: boolean;

  /**
   * Ignore decryption errors and return null instead
   */
  ignoreDecryptionErrors?: boolean;

  /**
   * Enable compression for this operation
   */
  compress?: boolean;

  /**
   * Time to live in milliseconds
   */
  ttl?: number;

  /**
   * Sliding expiration - reset TTL on access
   */
  sliding?: boolean;

  /**
   * Expire at this absolute time — a `Date` or epoch-milliseconds timestamp
   * (overrides `ttl`). A time already in the past means the item is treated as
   * never stored with an expiry (it will not be written with a future expiry).
   */
  expireAt?: Date | number;

  /**
   * Alias of `expireAt`, kept for backward compatibility. Like `expireAt` this
   * is an ABSOLUTE `Date` / epoch-ms timestamp, NOT a duration — for a
   * duration-from-now use `ttl`. Prefer `expireAt` in new code.
   */
  expireAfter?: Date | number;

  /**
   * Tags for grouping and querying
   */
  tags?: string[];

  /**
   * Namespace for isolation
   */
  namespace?: string;

  /**
   * Metadata to attach
   */
  metadata?: Record<string, unknown>;

  /**
   * Compute + store an integrity checksum for this write and verify it on read.
   */
  verify?: boolean;

  /**
   * Durable write — read the value back and verify it after writing, retrying
   * on mismatch. Guards against silent partial writes.
   */
  durable?: boolean;

  /**
   * On a checksum mismatch during read, return null instead of throwing
   * IntegrityError (after mirror read-repair has been attempted).
   */
  ignoreCorruption?: boolean;
}

/**
 * Storage value with metadata
 */
export interface StorageValue<T = unknown> {
  /**
   * The actual stored value
   */
  value: T;

  /**
   * Creation timestamp
   */
  created: number;

  /**
   * Last update timestamp
   */
  updated: number;

  /**
   * Expiration timestamp (if TTL is set)
   */
  expires?: number;

  /**
   * Tags for grouping
   */
  tags?: string[];

  /**
   * Custom metadata
   */
  metadata?: Record<string, unknown>;

  /**
   * Whether value is encrypted
   */
  encrypted?: boolean;

  /**
   * Whether value is compressed
   */
  compressed?: boolean;

  /**
   * Integrity checksum (FNV-1a) over the stored value, present when integrity
   * is enabled. Verified on read to detect corruption.
   */
  checksum?: string;
}

/**
 * Storage change event
 */
export interface StorageChange<T = unknown> {
  /**
   * The key that changed
   */
  key: string;

  /**
   * Old value (if available)
   */
  oldValue?: T;

  /**
   * New value (if available)
   */
  newValue?: T;

  /**
   * Source of the change
   */
  source: 'local' | 'remote' | 'sync';

  /**
   * Storage type where change occurred
   */
  storage: StorageType;

  /**
   * Timestamp of change
   */
  timestamp: number;
}

/**
 * Subscription callback
 */
export type SubscriptionCallback<T = unknown> = (change: StorageChange<T>) => void;

/**
 * Unsubscribe function
 */
export type UnsubscribeFunction = () => void;

/**
 * Query operators for advanced operations
 */
export interface QueryOperators {
  $eq?: unknown;
  $ne?: unknown;
  $gt?: number | string;
  $gte?: number | string;
  $lt?: number | string;
  $lte?: number | string;
  $in?: unknown[];
  $nin?: unknown[];
  $regex?: string | RegExp;
  $exists?: boolean;
  $type?: string;
  $and?: QueryCondition[];
  $or?: QueryCondition[];
  $not?: QueryCondition;
}

/**
 * Query condition
 */
export type QueryCondition = {
  [key: string]: unknown | QueryOperators;
};

/**
 * Migration interface
 */
export interface Migration {
  /**
   * Migration version
   */
  version: number;

  /**
   * Migration description
   */
  description?: string;

  /**
   * Run the migration
   */
  up(storage: StorageAdapter): Promise<void>;

  /**
   * Rollback the migration
   */
  down?(storage: StorageAdapter): Promise<void>;
}

/**
 * Export/Import formats
 */
export type ExportFormat = 'json';

/**
 * Export options
 */
export interface ExportOptions {
  /**
   * Format to export in
   */
  format?: ExportFormat;

  /**
   * Include metadata
   */
  includeMetadata?: boolean;

  /**
   * Keys to export (all if not specified)
   */
  keys?: string[];

  /**
   * Export only from this storage type. When omitted, keys are gathered across
   * all adapters and read from the default adapter.
   */
  storage?: StorageType;

  /**
   * Pretty print JSON
   */
  pretty?: boolean;
}

/**
 * Import options
 */
export interface ImportOptions {
  /**
   * Format to import from
   */
  format?: ExportFormat;

  /**
   * Import into this storage type (defaults to the default adapter).
   */
  storage?: StorageType;

  /**
   * Overwrite existing keys
   */
  overwrite?: boolean;

  /**
   * Merge strategy
   */
  merge?: 'replace' | 'deep' | 'shallow';
}

/**
 * Query options
 */
export interface QueryOptions {
  /**
   * Limit number of results
   */
  limit?: number;

  /**
   * Skip number of results
   */
  skip?: number;

  /**
   * Sort by field
   */
  sort?: string | { [field: string]: 1 | -1 };

  /**
   * Select specific fields
   */
  select?: string[];
}

/**
 * Observer callback type
 */
export type ObserverCallback = (event: StorageEvent) => void;

/**
 * Storage event
 */
export interface StorageEvent {
  /**
   * Event type
   */
  type: 'set' | 'remove' | 'clear' | 'expire';

  /**
   * Affected key(s)
   */
  key?: string | string[];

  /**
   * New value (for set events)
   */
  value?: unknown;

  /**
   * Storage type
   */
  storage: StorageType;

  /**
   * Event timestamp
   */
  timestamp: number;
}

/**
 * Storage metadata
 */
export interface StorageMetadata {
  /**
   * Creation timestamp
   */
  created?: number;

  /**
   * Last update timestamp
   */
  updated?: number;

  /**
   * Expiration timestamp
   */
  expires?: number;

  /**
   * Associated tags
   */
  tags?: string[];

  /**
   * Custom metadata
   */
  [key: string]: unknown;
}
