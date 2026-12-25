/**
 * Cookie Adapter - Browser cookie implementation
 * Provides limited storage with 4KB per cookie limit
 */

import { BaseAdapter } from '@/core/BaseAdapter';
import type {
  StorageType,
  StorageCapabilities,
  StorageValue,
  ClearOptions,
  SizeInfo,
} from '@/types';
import { serialize, deserialize } from '@/utils';
import { StorageError, QuotaExceededError } from '@/utils/errors';
import { logger } from '@/utils/logger';
import { getAllCookies, getCookie, setCookie, type CookieOptions } from './cookies';

/**
 * Browser cookie adapter
 */
export class CookieAdapter extends BaseAdapter {
  readonly name: StorageType = 'cookies';
  readonly capabilities: StorageCapabilities = {
    persistent: true,
    synchronous: true, // document.cookie backend is synchronous
    observable: false, // No native change events
    transactional: false,
    queryable: true,
    maxSize: 4096, // 4KB per cookie
    binary: false,
    encrypted: false,
    crossTab: true, // Cookies are shared across tabs
  };

  private prefix: string;
  private cookieOptions: CookieOptions;
  private maxCookieSize = 4096; // 4KB limit per cookie

  constructor(prefix = 'strata_', options: CookieOptions = {}) {
    super();
    this.prefix = prefix;
    // Secure-by-default: SameSite=Lax mitigates CSRF/cross-site leakage unless
    // the caller explicitly opts into a different policy. `path` defaults to '/'.
    this.cookieOptions = {
      path: '/',
      sameSite: 'lax',
      ...options,
    };
  }

  /**
   * Check if cookies are available
   */
  async isAvailable(): Promise<boolean> {
    if (typeof window === 'undefined' || !navigator.cookieEnabled) {
      return false;
    }

    // Test if we can actually set cookies
    try {
      const testKey = `${this.prefix}test`;
      setCookie(testKey, 'test', { maxAge: 1 });
      const result = getCookie(testKey) === 'test';
      this.deleteCookie(testKey);
      return result;
    } catch {
      return false;
    }
  }

  /**
   * Initialize the adapter
   */
  configure(config?: CookieOptions & { prefix?: string }): void {
    if (!config) return;
    const { prefix, ...cookieOptions } = config;
    if (prefix !== undefined) {
      this.prefix = prefix;
    }
    this.cookieOptions = { ...this.cookieOptions, ...cookieOptions };
  }

  async initialize(config?: CookieOptions & { prefix?: string }): Promise<void> {
    this.configure(config);
    this.startTTLCleanup();
  }

  /** Whether the cookie jar is usable right now, without awaiting anything. */
  isAvailableSync(): boolean {
    try {
      if (typeof document === 'undefined') return false;
      const testKey = `${this.prefix}__test__`;
      document.cookie = `${testKey}=test; path=/`;
      const ok = document.cookie.includes(testKey);
      this.deleteCookie(testKey);
      return ok;
    } catch {
      return false;
    }
  }

  /**
   * Get a value from cookies
   */
  async get<T = unknown>(key: string): Promise<StorageValue<T> | null> {
    return this.getSync<T>(key);
  }

  /**
   * Get a value from cookies (synchronous)
   */
  getSync<T = unknown>(key: string): StorageValue<T> | null {
    const cookieKey = this.prefix + key;
    const value = getCookie(cookieKey);

    if (!value) return null;

    let decoded: string;
    try {
      decoded = decodeURIComponent(value);
    } catch {
      // Not percent-encoded — so not written by this adapter.
      logger.debug(`${this.name}: skipping cookie "${key}" — not written by this adapter.`);
      return null;
    }

    // The cookie jar is shared with the server and every script on the origin.
    // A cookie that is not our envelope belongs to somebody else; skip it
    // silently rather than reporting a parse failure about their data.
    const parsed = this.parseOwnValue<T>(decoded, key);
    if (!parsed) return null;

    if (this.isExpired(parsed)) {
      this.removeSync(key);
      return null;
    }

    return parsed;
  }

  /**
   * Set a value in cookies
   */
  async set<T = unknown>(key: string, value: StorageValue<T>): Promise<void> {
    this.setSync(key, value);
  }

  /**
   * Set a value in cookies (synchronous)
   */
  setSync<T = unknown>(key: string, value: StorageValue<T>): void {
    const cookieKey = this.prefix + key;
    const oldValue = this.getSync(key);

    try {
      const serialized = serialize(value);
      const encoded = encodeURIComponent(serialized);

      // Check size limit
      if (encoded.length > this.maxCookieSize) {
        throw new QuotaExceededError(
          `Cookie size ${encoded.length} exceeds limit ${this.maxCookieSize}`,
          { key, size: encoded.length },
        );
      }

      // Set cookie with options
      const options: CookieOptions = { ...this.cookieOptions };

      // Handle TTL
      if (value.expires) {
        const maxAge = Math.floor((value.expires - Date.now()) / 1000);
        if (maxAge > 0) {
          options.maxAge = maxAge;
        }
      }

      setCookie(cookieKey, encoded, options);
      this.emitChange(key, oldValue?.value, value.value, 'local');
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        throw error;
      }
      throw new StorageError(`Failed to set cookie ${key}: ${error}`);
    }
  }

  /**
   * Remove a value from cookies
   */
  async remove(key: string): Promise<void> {
    this.removeSync(key);
  }

  /**
   * Remove a value from cookies (synchronous)
   */
  removeSync(key: string): void {
    const cookieKey = this.prefix + key;

    // Read raw — NOT via getSync(), which deletes expired cookies by calling
    // removeSync() and would recurse here forever. Only read with a listener.
    let oldValue: StorageValue | null = null;
    if (this.hasChangeListeners()) {
      const raw = getCookie(cookieKey);
      if (raw) {
        try {
          oldValue = deserialize(decodeURIComponent(raw)) as StorageValue;
        } catch {
          oldValue = null;
        }
      }
    }

    this.deleteCookie(cookieKey);

    if (oldValue) {
      this.emitChange(key, oldValue.value, undefined, 'local');
    }
  }

  /**
   * Clear cookies
   */
  async clear(options?: ClearOptions): Promise<void> {
    this.clearSync(options);
  }

  /**
   * Clear cookies (synchronous)
   */
  clearSync(options?: ClearOptions): void {
    if (!options || (!options.pattern && !options.tags && !options.expiredOnly)) {
      // Delete only the cookies WE wrote. A name-only sweep deletes the
      // server's session cookie too when the prefix is empty.
      for (const { cookieKey } of this.ownCookies(true)) {
        this.deleteCookie(cookieKey);
      }

      this.emitChange('*', undefined, undefined, 'local');
      return;
    }

    // Synchronous filtered clear (mirrors BaseAdapter.clear logic). Driven from
    // owned entries INCLUDING expired ones, since `expiredOnly` filters on
    // exactly what `keysSync()` leaves out.
    for (const { key, value } of this.ownCookies(true)) {
      let shouldDelete = true;

      const pattern = options.pattern || options.prefix;
      if (pattern) {
        shouldDelete = this.filterKeys([key], pattern).length > 0;
      }

      if (shouldDelete && options.tags) {
        if (!value.tags || !options.tags.some((tag) => value.tags?.includes(tag))) {
          shouldDelete = false;
        }
      }

      if (shouldDelete && options.expiredOnly && !this.isExpired(value)) {
        shouldDelete = false;
      }

      if (shouldDelete) {
        this.removeSync(key);
      }
    }
  }

  /**
   * Get all keys
   */
  async keys(pattern?: string | RegExp): Promise<string[]> {
    return this.keysSync(pattern);
  }

  /**
   * Get all keys (synchronous)
   */
  keysSync(pattern?: string | RegExp): string[] {
    return this.filterKeys(
      this.ownCookies().map((entry) => entry.key),
      pattern,
    );
  }

  /**
   * Every cookie on this origin that this adapter actually owns, envelope
   * already parsed. The cookie jar is shared with the server and with every
   * script on the origin, so name alone cannot identify our data — shape can.
   */
  protected ownCookies(
    includeExpired = false,
  ): Array<{ key: string; cookieKey: string; value: StorageValue }> {
    const owned: Array<{ key: string; cookieKey: string; value: StorageValue }> = [];

    for (const [cookieKey, raw] of getAllCookies()) {
      if (!cookieKey.startsWith(this.prefix)) continue;

      const key = cookieKey.substring(this.prefix.length);
      let decoded: string;
      try {
        decoded = decodeURIComponent(raw);
      } catch {
        continue;
      }

      const value = this.parseOwnValue(decoded, key);
      if (!value) continue;
      if (!includeExpired && this.isExpired(value)) continue;

      owned.push({ key, cookieKey, value });
    }

    return owned;
  }

  /** Reclaim expired cookies, reading each once and reporting a real count. */
  async cleanupExpired(): Promise<number> {
    let removed = 0;
    for (const { key, value } of this.ownCookies(true)) {
      if (this.isExpired(value)) {
        this.removeSync(key);
        removed++;
      }
    }
    return removed;
  }

  /**
   * Check if key exists (synchronous)
   */
  hasSync(key: string): boolean {
    const value = this.getSync(key);
    return value !== null && !this.isExpired(value);
  }

  /**
   * Get storage size
   */
  async size(detailed?: boolean): Promise<SizeInfo> {
    const cookies = getAllCookies();
    let total = 0;
    let count = 0;
    let keySize = 0;
    let valueSize = 0;

    for (const [cookieKey, cookieValue] of cookies) {
      if (cookieKey.startsWith(this.prefix)) {
        count++;
        const itemSize = (cookieKey.length + cookieValue.length) * 2; // UTF-16
        total += itemSize;

        if (detailed) {
          keySize += cookieKey.length * 2;
          valueSize += cookieValue.length * 2;
        }
      }
    }

    const result: SizeInfo = { total, count };

    if (detailed) {
      result.detailed = {
        keys: keySize,
        values: valueSize,
        metadata: 0,
      };
    }

    return result;
  }

  /**
   * Delete a cookie
   */
  private deleteCookie(name: string): void {
    setCookie(name, '', { ...this.cookieOptions, maxAge: 0 });
  }
}
