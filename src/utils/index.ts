/**
 * Utility functions for Strata Storage
 * Zero dependencies - all utilities implemented from scratch
 */

import type { StorageValue } from '@/types';
import { ValidationError } from './errors';
import { isSafeKey, safeRegExp } from './safety';
import { deserialize, serialize } from './serialize';

export * from './events';
export * from './safety';
export * from './serialize';

/**
 * Check if code is running in a browser environment
 */
export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.document !== 'undefined';
}

/**
 * Check if code is running in Node.js
 */
export function isNode(): boolean {
  // Access `process` through globalThis so the universal core compiles without
  // Node ambient types and never throws in browsers where `process` is absent.
  const proc = (globalThis as { process?: { versions?: { node?: string } } }).process;
  return proc?.versions?.node !== undefined;
}

/**
 * Check if code is running in a Web Worker
 */
export function isWebWorker(): boolean {
  return (
    typeof self !== 'undefined' &&
    typeof (self as typeof globalThis & { importScripts?: unknown }).importScripts === 'function'
  );
}

/**
 * Check if code is running in Capacitor
 */
export function isCapacitor(): boolean {
  return typeof (window as Window & { Capacitor?: unknown })?.Capacitor !== 'undefined';
}

/**
 * Whether this is an installed iOS or Android app. A web build that merely bundles
 * `@capacitor/core` has the `Capacitor` global too, so `isCapacitor()` cannot tell.
 */
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const { Capacitor } = window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  return Capacitor?.isNativePlatform?.() ?? false;
}

/**
 * Deep clone an object (no dependencies!)
 */
export function deepClone<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return new Date(obj.getTime()) as unknown as T;
  if (obj instanceof Array) return obj.map((item) => deepClone(item)) as unknown as T;
  if (obj instanceof RegExp) return new RegExp(obj.source, obj.flags) as unknown as T;

  const clonedObj = {} as T;
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      clonedObj[key] = deepClone(obj[key]);
    }
  }
  return clonedObj;
}

/**
 * Deep merge objects.
 *
 * Security: skips the prototype-pollution keys (`__proto__`, `constructor`,
 * `prototype`) so a malicious source object cannot mutate `Object.prototype`.
 */
export function deepMerge<T extends Record<string, unknown>>(
  target: T,
  ...sources: Partial<T>[]
): T {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    for (const key in source) {
      // Skip own dangerous keys; never let untrusted data reach the prototype.
      if (!Object.prototype.hasOwnProperty.call(source, key) || !isSafeKey(key)) continue;
      if (isObject(source[key])) {
        if (!target[key]) Object.assign(target, { [key]: {} });
        deepMerge(target[key] as Record<string, unknown>, source[key] as Record<string, unknown>);
      } else {
        Object.assign(target, { [key]: source[key] });
      }
    }
  }

  return deepMerge(target, ...sources);
}

/**
 * Check if value is a plain object
 */
export function isObject(item: unknown): item is Record<string, unknown> {
  return item !== null && typeof item === 'object' && item.constructor === Object;
}

/**
 * Generate a unique ID
 */
export function generateId(): string {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substring(2, 9);
  return `${timestamp}-${randomPart}`;
}

/**
 * Simple glob pattern matching.
 *
 * Security: glob metacharacters are escaped before compilation and the source
 * is length-capped via {@link safeRegExp}, so a hostile glob cannot inject an
 * arbitrary regex or supply an unbounded pattern.
 */
export function matchGlob(pattern: string, str: string): boolean {
  const regexPattern = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');

  return safeRegExp(`^${regexPattern}$`).test(str);
}

/**
 * Format bytes to human readable
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 Bytes';

  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];

  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Parse size string to bytes
 */
export function parseSize(size: string | number): number {
  if (typeof size === 'number') return size;

  const units: Record<string, number> = {
    b: 1,
    byte: 1,
    bytes: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
    tb: 1024 * 1024 * 1024 * 1024,
  };

  const match = size.toLowerCase().match(/^(\d+(?:\.\d+)?)\s*([a-z]+)?$/);
  if (!match) {
    throw new ValidationError('Invalid size format', {
      provided: size,
      expected: 'Number with unit (e.g., 5MB, 1GB)',
    });
  }

  const [, num, unit = 'b'] = match;
  const multiplier = units[unit] || 1;

  return parseFloat(num) * multiplier;
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      func(...args);
    };

    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Throttle function
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  func: T,
  limit: number,
): (...args: Parameters<T>) => void {
  let inThrottle = false;

  return function executedFunction(...args: Parameters<T>) {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * Promise with timeout
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  errorMessage = 'Operation timed out',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(errorMessage));
    }, timeoutMs);

    promise
      .then(resolve)
      .catch(reject)
      .finally(() => clearTimeout(timer));
  });
}

/**
 * Retry with exponential backoff
 */
export async function retry<T>(
  fn: () => Promise<T>,
  options: {
    maxRetries?: number;
    initialDelay?: number;
    maxDelay?: number;
    factor?: number;
  } = {},
): Promise<T> {
  const { maxRetries = 3, initialDelay = 100, maxDelay = 10000, factor = 2 } = options;

  let lastError: Error;
  let delay = initialDelay;

  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      if (i === maxRetries) break;

      await sleep(delay);
      delay = Math.min(delay * factor, maxDelay);
    }
  }

  throw lastError!;
}

/**
 * Sleep for specified milliseconds
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Create a deferred promise
 */
export function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

/**
 * Whether a deserialized value is a StorageValue envelope this library wrote.
 *
 * 🔴 This is the definition of "a key this adapter owns", and it is the ONLY
 * thing that can answer that question when the key prefix is empty. Web
 * adapters share their storage area with every other script on the origin, and
 * an empty prefix makes `startsWith(prefix)` true for every key there — so name
 * alone cannot distinguish our data from a third-party script's. Shape can.
 *
 * A value failing this check is not an error: it is evidence the key belongs to
 * somebody else, which is the ordinary case in a shared area. Callers skip it
 * silently rather than reporting a failure about data they do not own.
 *
 * Deliberately strict — `created` and `updated` are written by every write path
 * (`Strata.set`, `setSync`, import, restore) and are finite numbers, so a
 * foreign object that merely happens to carry a `value` key does not qualify.
 */
export function isStorageEnvelope(value: unknown): value is StorageValue {
  if (!isObject(value)) return false;
  if (!('value' in value)) return false;
  if (!Number.isFinite(value.created) || !Number.isFinite(value.updated)) return false;
  if ('expires' in value && value.expires !== undefined && !Number.isFinite(value.expires)) {
    return false;
  }
  return true;
}

/**
 * Calculate object size in bytes (rough estimate)
 */
export function getObjectSize(obj: unknown): number {
  const seen = new WeakSet();

  function calculateSize(item: unknown): number {
    if (item === null || item === undefined) return 0;

    const type = typeof item;

    switch (type) {
      case 'boolean':
        return 4;
      case 'number':
        return 8;
      case 'string':
        return (item as string).length * 2; // UTF-16
      case 'bigint':
        return item.toString().length;
      case 'object':
        if (seen.has(item as object)) return 0;
        seen.add(item as object);

        if (item instanceof Date) return 8;
        if (item instanceof RegExp) return item.toString().length * 2;
        if (Array.isArray(item)) {
          return item.reduce((sum, val) => sum + calculateSize(val), 0);
        }

        return Object.entries(item as Record<string, unknown>).reduce(
          (sum, [key, val]) => sum + key.length * 2 + calculateSize(val),
          0,
        );
      default:
        return 0;
    }
  }

  return calculateSize(obj);
}

/**
 * Upper bound on storage-key length. Real keys are short; an unbounded key is a
 * memory/DoS vector and offers no legitimate benefit. 1024 chars is generous.
 */
export const MAX_KEY_LENGTH = 1024;

/**
 * Check if a value is a valid storage key.
 *
 * A valid key is a non-empty string within {@link MAX_KEY_LENGTH} characters
 * that is not a prototype-pollution key (`__proto__`, `constructor`,
 * `prototype`) — those must never be used as storage keys.
 */
export function isValidKey(key: unknown): key is string {
  return (
    typeof key === 'string' && key.length > 0 && key.length <= MAX_KEY_LENGTH && isSafeKey(key)
  );
}

/**
 * Check if a value can be stored. Allows any value except `undefined`. Symbols
 * and functions are rejected because they are not JSON-serializable and cannot
 * round-trip through any storage backend.
 */
export function isValidValue(value: unknown): boolean {
  if (value === undefined) return false;
  const t = typeof value;
  if (t === 'function' || t === 'symbol') return false;
  return true;
}

/**
 * Serialize a value for storage
 */
export function serializeValue(value: unknown): string {
  return serialize(value);
}

/**
 * Deserialize a value from storage
 */
export function deserializeValue(value: string): unknown {
  return deserialize(value);
}

/**
 * Create an error with additional context
 */
interface ExtendedError extends Error {
  code?: string;
  details?: unknown;
}

export function createError(message: string, code?: string, details?: unknown): Error {
  const error = new Error(message) as ExtendedError;
  error.code = code;
  error.details = details;
  return error;
}
