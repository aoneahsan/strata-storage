/**
 * Cache Adapter - Service Worker Cache API implementation
 * Provides network-aware storage for offline support
 */

import { BaseAdapter } from '@/core/BaseAdapter';
import type {
  StorageType,
  StorageCapabilities,
  StorageValue,
  ClearOptions,
  SizeInfo,
  QueryCondition,
} from '@/types';
import { getObjectSize, serialize, deserialize } from '@/utils';
import {
  StorageError,
  QuotaExceededError,
  NotSupportedError,
  StorageReadError,
} from '@/utils/errors';

/**
 * Cache API adapter for Service Worker environments
 */
export class CacheAdapter extends BaseAdapter {
  readonly name: StorageType = 'cache';
  readonly capabilities: StorageCapabilities = {
    persistent: true,
    synchronous: false,
    observable: false, // No native change events
    transactional: false,
    queryable: true,
    maxSize: -1, // Browser dependent, typically GBs
    binary: true, // Supports binary data via Response
    encrypted: false,
    crossTab: true, // Shared across tabs via Service Worker
  };

  private cacheName: string;
  private baseUrl: string;
  private cache?: Cache;

  constructor(cacheName = 'strata-storage-v1', baseUrl = 'https://strata.local/') {
    super();
    this.cacheName = cacheName;
    this.baseUrl = baseUrl;
  }

  /**
   * Check if Cache API is available
   */
  async isAvailable(): Promise<boolean> {
    return typeof window !== 'undefined' && 'caches' in window && typeof caches.open === 'function';
  }

  /**
   * Initialize the adapter
   */
  configure(config?: { cacheName?: string; baseUrl?: string }): void {
    if (config?.cacheName) this.cacheName = config.cacheName;
    if (config?.baseUrl) this.baseUrl = config.baseUrl;
  }

  async initialize(config?: { cacheName?: string; baseUrl?: string }): Promise<void> {
    this.configure(config);

    await this.openCache();
    this.startTTLCleanup();
  }

  /**
   * Open cache
   */
  private async openCache(): Promise<Cache> {
    if (this.cache) return this.cache;

    if (!('caches' in window)) {
      throw new NotSupportedError('Cache API not available');
    }

    this.cache = await caches.open(this.cacheName);
    return this.cache;
  }

  /**
   * Run an operation on a live Cache. A Cache deleted elsewhere (site data
   * cleared, `caches.delete` in another tab) answers NotFoundError to every call;
   * the handle is dropped and reopened once before the failure is reported.
   */
  private async withCache<R>(operation: (cache: Cache) => Promise<R>): Promise<R> {
    const cache = await this.openCache();
    try {
      return await operation(cache);
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== 'NotFoundError') throw error;
      if (this.cache === cache) this.cache = undefined;
      return operation(await this.openCache());
    }
  }

  /**
   * Create URL for key
   */
  private keyToUrl(key: string): string {
    return new URL(encodeURIComponent(key), this.baseUrl).href;
  }

  /**
   * Extract key from URL
   */
  private urlToKey(url: string): string {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const lastSegment = pathname.split('/').pop() || '';
    return decodeURIComponent(lastSegment);
  }

  /**
   * Get a value from cache
   */
  async get<T = unknown>(key: string): Promise<StorageValue<T> | null> {
    let raw: string | undefined;
    try {
      raw = await this.withCache(async (cache) => {
        const response = await cache.match(this.keyToUrl(key));
        return response?.text();
      });
    } catch (error) {
      throw new StorageReadError(key, this.name, error);
    }
    if (raw === undefined) return null;

    // `setBinary()` entries share this cache and carry no envelope; they are not
    // readable through get().
    const data = this.parseOwnValue<T>(raw, key);
    if (!data) return null;

    if (this.isExpired(data)) {
      await this.dropExpired(key);
      return null;
    }
    return data;
  }

  /**
   * Set a value in cache
   */
  async set<T = unknown>(key: string, value: StorageValue<T>): Promise<void> {
    const url = this.keyToUrl(key);
    const oldValue = await this.readPrevious(key);

    try {
      // Create Response with the data (shared serialize preserves Date/Map/Set
      // etc., matching the other adapters instead of raw JSON).
      const createResponse = () =>
        new Response(serialize(value), {
          headers: {
            'Content-Type': 'application/json',
            'X-Strata-Created': value.created.toString(),
            'X-Strata-Updated': value.updated.toString(),
            'X-Strata-Expires': value.expires?.toString() || '',
          },
        });

      await this.withCache((cache) => cache.put(url, createResponse()));
      this.emitChange(key, oldValue?.value, value.value, 'local');
    } catch (error) {
      if (this.isQuotaError(error)) {
        throw new QuotaExceededError('Cache quota exceeded', { key, size: getObjectSize(value) });
      }
      throw new StorageError(`Failed to set key ${key} in cache: ${error}`);
    }
  }

  /**
   * Remove a value from cache
   */
  async remove(key: string): Promise<void> {
    const url = this.keyToUrl(key);

    // Read raw via cache.match — NOT via get(), which deletes an expired entry
    // by awaiting remove(), recursing here and never resolving. Only read when
    // a listener needs the old value.
    let oldValue: StorageValue | null = null;
    if (this.hasChangeListeners()) {
      const response = await this.withCache((cache) => cache.match(url));
      if (response) {
        try {
          oldValue = deserialize(await response.text()) as StorageValue;
        } catch {
          oldValue = null;
        }
      }
    }

    const deleted = await this.withCache((cache) => cache.delete(url));

    if (deleted && oldValue) {
      this.emitChange(key, oldValue.value, undefined, 'local');
    }
  }

  /**
   * Clear cache
   */
  async clear(options?: ClearOptions): Promise<void> {
    if (!options || (!options.pattern && !options.tags && !options.expiredOnly)) {
      // Delete and recreate cache
      await caches.delete(this.cacheName);
      this.cache = await caches.open(this.cacheName);
      this.emitChange('*', undefined, undefined, 'local');
      return;
    }

    // Use base implementation for filtered clear
    await super.clear(options);
  }

  /**
   * Get all keys
   */
  async keys(pattern?: string | RegExp): Promise<string[]> {
    const requests = await this.withCache((cache) => cache.keys());
    const keys: string[] = [];

    for (const request of requests) {
      const key = this.urlToKey(request.url);

      // Check if not expired
      if (await this.isListable(key)) {
        keys.push(key);
      }
    }

    return this.filterKeys(keys, pattern);
  }

  /**
   * Query cache with conditions
   */
  async query<T = unknown>(condition: QueryCondition): Promise<Array<{ key: string; value: T }>> {
    const requests = await this.withCache((cache) => cache.keys());
    const results: Array<{ key: string; value: T }> = [];

    for (const request of requests) {
      const key = this.urlToKey(request.url);
      const value = await this.get<T>(key);
      const isStorageQuery = this.isStorageMetadataQuery(condition);
      const normalizedCondition = isStorageQuery
        ? condition
        : (this.normalizeValueQueryCondition(condition) as QueryCondition);

      if (
        value &&
        (isStorageQuery
          ? this.queryEngine.matches(value, normalizedCondition)
          : this.queryEngine.matches(value.value, normalizedCondition))
      ) {
        results.push({ key, value: value.value });
      }
    }

    return results;
  }

  /**
   * Get storage size
   */
  async size(detailed?: boolean): Promise<SizeInfo> {
    const requests = await this.withCache((cache) => cache.keys());
    let total = 0;
    let count = 0;
    let keySize = 0;
    let valueSize = 0;
    let metadataSize = 0;

    for (const request of requests) {
      const response = await this.withCache((cache) => cache.match(request));
      if (response) {
        count++;
        const key = this.urlToKey(request.url);
        const blob = await response.blob();
        const contentSize = blob.size;

        total += key.length * 2 + contentSize;

        if (detailed) {
          keySize += key.length * 2;
          valueSize += contentSize;

          // Headers contribute to metadata
          const headers = response.headers;
          headers.forEach((value, key) => {
            metadataSize += (key.length + value.length) * 2;
          });
        }
      }
    }

    const result: SizeInfo = { total, count };

    if (detailed) {
      result.detailed = {
        keys: keySize,
        values: valueSize,
        metadata: metadataSize,
      };
    }

    return result;
  }

  /**
   * Store binary data
   */
  async setBinary(
    key: string,
    data: ArrayBuffer | Blob,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const url = this.keyToUrl(key);
    const now = Date.now();

    // Create storage value for metadata
    const storageMetadata: StorageValue = {
      value: metadata || {},
      created: now,
      updated: now,
      metadata: { binary: true, size: data instanceof ArrayBuffer ? data.byteLength : data.size },
    };

    // Create Response with binary data
    const createResponse = () =>
      new Response(data, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Strata-Metadata': JSON.stringify(storageMetadata),
        },
      });

    await this.withCache((cache) => cache.put(url, createResponse()));
    this.emitChange(key, undefined, metadata || {}, 'local');
  }

  /**
   * Get binary data
   */
  async getBinary(
    key: string,
  ): Promise<{ data: ArrayBuffer; metadata?: Record<string, unknown> } | null> {
    const url = this.keyToUrl(key);

    try {
      const response = await this.withCache((cache) => cache.match(url));
      if (!response) return null;

      const metadataHeader = response.headers.get('X-Strata-Metadata');
      const metadata = metadataHeader ? JSON.parse(metadataHeader) : null;

      // Check if it's binary data
      if (response.headers.get('Content-Type') !== 'application/octet-stream') {
        return null;
      }

      const data = await response.arrayBuffer();
      return { data, metadata: metadata?.value };
    } catch (error) {
      throw new StorageReadError(key, this.name, error);
    }
  }

  /**
   * Close the adapter
   */
  async close(): Promise<void> {
    this.cache = undefined;

    await super.close();
  }

  /**
   * Check if error is quota exceeded
   */
  private isQuotaError(error: unknown): boolean {
    if (error instanceof Error || error instanceof DOMException) {
      return error.name === 'QuotaExceededError' || error.message.toLowerCase().includes('quota');
    }
    return false;
  }
}
