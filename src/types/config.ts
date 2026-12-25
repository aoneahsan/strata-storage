/**
 * How a Strata instance is set up
 */

import type { Platform, StorageType } from './values';

/**
 * Strata configuration
 */
export interface StrataConfig {
  /**
   * Target platform
   */
  platform?: Platform;

  /**
   * Instance-wide key namespace. When set, every key is transparently stored
   * under `"<namespace>:<key>"` and presented back without the prefix, isolating
   * this instance's keyspace (e.g. per-tenant / per-user). A per-call
   * `options.namespace` overrides it.
   */
  namespace?: string;

  /**
   * Default storage types in order of preference
   */
  defaultStorages?: StorageType[];

  /**
   * Whether an instance that lists `secure` may use an unencrypted store when the
   * encrypted one cannot serve the operation. Default `false`: it throws instead.
   *
   * - `'web'`: allowed in a browser, where no encrypted native store exists, and
   *   still refused inside an iOS or Android app. Use it when one config serves both.
   * - `true`: allowed everywhere.
   *
   * It applies to stores listed after `secure`, in `defaultStorages` or in a
   * per-call `storage` list. The synchronous API has no encrypted store, so
   * `setSync()` follows the same rule.
   */
  allowInsecureFallback?: boolean | 'web';

  /**
   * Key prefix for the web adapters that share a storage area with every other
   * script on the origin (`localStorage`, `sessionStorage`).
   *
   * Defaults to `'strata:'` as of 3.0.0. Set `false` (or `''`) for the pre-3.0
   * behaviour of writing to the bare key.
   *
   * 🔴 **Take the opt-out when anything outside this library reads a physical key
   * directly** — a pre-paint theme script that runs before any module loads, or a
   * logger reading its own level. Those readers know the exact key name, and a
   * prefix changes it underneath them. `migrateLegacyKeys` keeps the *data*
   * reachable through this library, but it cannot fix a hard-coded reader.
   *
   * Composes with `namespace`, which is a separate mechanism and unaffected:
   * the physical key is `<keyPrefix><namespace>:<key>`. A per-adapter
   * `adapters.localStorage.prefix` overrides this for that adapter.
   */
  keyPrefix?: string | false;

  /**
   * Whether the shared-area web adapters may adopt pre-3.0 unprefixed entries.
   * Default `true`.
   *
   * Migration is per key and happens on read: a miss at the prefixed key falls
   * back to the bare key, and if the value is one of ours it is moved under the
   * prefix. It never overwrites an existing prefixed value, and it never adopts a
   * value that is not a `StorageValue` envelope — which is what stops it taking
   * another application's keys.
   *
   * Set `false` when two applications share an origin and one of them is still on
   * 2.x, so that upgrading one does not move keys the other still reads.
   */
  migrateLegacyKeys?: boolean;

  /**
   * Adapter configuration
   */
  adapters?: {
    memory?: boolean | { maxSize?: number };
    localStorage?: boolean | { prefix?: string };
    sessionStorage?: boolean | { prefix?: string };
    indexedDB?: boolean | { dbName?: string; version?: number };
    cookies?: boolean | { secure?: boolean; sameSite?: 'strict' | 'lax' | 'none' };
    cache?: boolean | { cacheName?: string };
    preferences?: boolean;
    sqlite?: boolean | { filename?: string };
    filesystem?: boolean | { directory?: string };
    secure?: boolean;
  };

  /**
   * @deprecated Nothing reads this option. It goes in the next major version.
   * Native adapters are registered with `registerCapacitorAdapters()`.
   */
  native?: {
    preferences?: boolean;
    sqlite?: boolean;
    secure?: boolean;
    filesystem?: boolean;
  };

  /**
   * Sync configuration
   */
  sync?: {
    enabled?: boolean;
    storages?: StorageType[];
    /** @deprecated Nothing reads this option. It goes in the next major version. */
    interval?: number;
    conflictResolution?: 'latest' | 'merge' | ((conflicts: unknown[]) => unknown);
  };

  /**
   * @deprecated Nothing reads this option. It goes in the next major version.
   * The Cache API adapter takes `adapters.cache`.
   */
  cache?: {
    enabled?: boolean;
    maxSize?: string | number;
    ttl?: number;
  };

  /**
   * Compression configuration
   */
  compression?: {
    enabled?: boolean;
    threshold?: number;
    /**
     * Compression algorithm. Only the bundled zero-dependency LZ codec is
     * implemented (`'lz'`).
     */
    algorithm?: 'lz';
  };

  /**
   * Encryption configuration
   */
  encryption?: {
    enabled?: boolean;
    algorithm?: 'AES-GCM' | 'AES-CBC';
    password?: string;
    keyLength?: 128 | 192 | 256;
    iterations?: number;
    saltLength?: number;
    keyDerivation?: 'PBKDF2';
  };

  /**
   * TTL (Time To Live) configuration
   */
  ttl?: {
    /**
     * Default TTL in milliseconds
     */
    defaultTTL?: number;

    /**
     * Cleanup interval in milliseconds (default: 60000 - 1 minute)
     */
    cleanupInterval?: number;

    /**
     * Enable automatic cleanup (default: true)
     */
    autoCleanup?: boolean;

    /**
     * Maximum number of items to check per cleanup cycle
     */
    batchSize?: number;

    /**
     * Make reads slide (extend) the expiration by default, so callers don't have
     * to pass `{ sliding: true }` on every `get()`. A per-call `options.sliding`
     * still overrides this. Default: false.
     */
    slidingTTL?: boolean;

    /**
     * Callback when items expire
     */
    onExpire?: (keys: string[]) => void;
  };

  /**
   * Data integrity — compute + verify an FNV-1a checksum on every value so
   * corruption is detected on read. Off by default.
   */
  integrity?: boolean;

  /**
   * Durable writes — read back and verify every write, retrying on mismatch.
   * Off by default (adds one read per write).
   */
  durableWrites?: boolean;

  /**
   * Mirror every write/remove to these backup storage types. On a primary read
   * miss or corruption, the value is recovered from a mirror (read-repair).
   */
  mirror?: StorageType[];

  /**
   * Periodic automatic snapshot of all data to a durable storage type.
   */
  autoBackup?: {
    /** Interval in milliseconds between snapshots. */
    interval: number;
    /** Storage type to write the snapshot to. */
    storage: StorageType;
    /** Key to store the snapshot under (default `__strata_backup__`). */
    key?: string;
  };

  /**
   * Debug configuration
   */
  debug?: {
    enabled?: boolean;
    verbosity?: 'minimal' | 'normal' | 'verbose';
    /** @deprecated Nothing reads this option. It goes in the next major version. Use `verbosity`. */
    logOperations?: boolean;
    /** @deprecated Nothing reads this option. It goes in the next major version. */
    logPerformance?: boolean;
  };

  /**
   * @deprecated Nothing reads this option. It goes in the next major version.
   */
  performance?: {
    slowThreshold?: number;
    batchSize?: number;
  };

  /**
   * Auto-initialize on creation (default: true)
   * Set to false for manual initialization control
   */
  autoInitialize?: boolean;

  /**
   * Default storage type when none specified
   */
  defaultStorage?: StorageType;
}

/**
 * Sync configuration
 */
export interface SyncConfig {
  /**
   * Enable sync
   */
  enabled?: boolean;

  /**
   * @deprecated Nothing reads this option. It goes in the next major version.
   */
  interval?: number;

  /**
   * Storage types to sync
   */
  storages?: StorageType[];

  /**
   * Conflict resolution strategy
   */
  conflictResolution?: 'latest' | 'merge' | ((conflicts: unknown[]) => unknown);
}

/**
 * Encryption configuration
 */
export interface EncryptionConfig {
  /**
   * Enable encryption
   */
  enabled?: boolean;

  /**
   * Encryption algorithm
   */
  algorithm?: 'AES-GCM' | 'AES-CBC';

  /**
   * Default password
   */
  password?: string;

  /**
   * Key derivation settings
   */
  keyLength?: 128 | 192 | 256;
  iterations?: number;
  saltLength?: number;
  keyDerivation?: 'PBKDF2';
}

/**
 * Compression configuration
 */
export interface CompressionConfig {
  /**
   * Enable compression
   */
  enabled?: boolean;

  /**
   * Minimum size to compress (bytes)
   */
  threshold?: number;

  /**
   * Compression algorithm. Only the bundled zero-dependency LZ codec is
   * implemented (`'lz'`).
   */
  algorithm?: 'lz';
}

/**
 * TTL configuration
 */
export interface TTLConfig {
  /**
   * Default TTL in milliseconds
   */
  defaultTTL?: number;

  /**
   * Cleanup interval
   */
  cleanupInterval?: number;

  /**
   * Auto cleanup
   */
  autoCleanup?: boolean;

  /**
   * Batch size for cleanup
   */
  batchSize?: number;

  /**
   * Expiration callback
   */
  onExpire?: (keys: string[]) => void;
}
