/**
 * Mirrored writes, write verification and repair of a damaged value
 */

import type { StorageAdapter, StorageOptions, StorageType, StorageValue } from '@/types';

import { logger } from '@/utils/logger';
import { StorageError } from '@/utils/errors';
import { computeChecksum, verifyChecksum } from '@/features/integrity';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.

import { StrataContext } from './StrataContext';

export abstract class StrataMirror extends StrataContext {
  // --- Recovery helpers ------------------------------------------------------

  // Resolve the configured mirror adapters, excluding the primary.
  protected mirrorAdapters(excludeName: StorageType): StorageAdapter[] {
    const mirrors = this.config.mirror;
    if (!mirrors?.length) return [];
    const result: StorageAdapter[] = [];
    for (const name of mirrors) {
      if (name === excludeName) continue;
      const adapter = this.adapters.get(name);
      if (adapter) result.push(adapter);
    }
    return result;
  }

  protected async mirrorWrite(
    key: string,
    value: StorageValue,
    primaryName: StorageType,
  ): Promise<void> {
    for (const adapter of this.mirrorAdapters(primaryName)) {
      try {
        await adapter.set(key, value);
      } catch (error) {
        logger.warn(`Mirror write to "${adapter.name}" failed for key "${key}":`, error);
      }
    }
  }

  protected async mirrorRemove(key: string, primaryName: StorageType): Promise<void> {
    for (const adapter of this.mirrorAdapters(primaryName)) {
      try {
        await adapter.remove(key);
      } catch (error) {
        logger.warn(`Mirror remove on "${adapter.name}" failed for key "${key}":`, error);
      }
    }
  }

  // Read the value back after writing and verify it; rewrite + retry on mismatch.
  protected async verifyDurableWrite(
    adapter: StorageAdapter,
    key: string,
    expected: StorageValue,
  ): Promise<void> {
    const expectedChecksum = expected.checksum ?? computeChecksum(expected.value);
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const readback = await adapter.get(key);
      const actualChecksum = readback
        ? (readback.checksum ?? computeChecksum(readback.value))
        : undefined;
      if (actualChecksum === expectedChecksum) return;
      if (attempt < maxAttempts) await adapter.set(key, expected);
    }
    throw new StorageError(
      `Durable write verification failed for key "${key}" after ${maxAttempts} attempts`,
      { key, storage: adapter.name },
    );
  }

  // Recover a corrupted primary value from a mirror that still verifies, writing
  // it back to the primary (read-repair). Returns the decoded value or undefined.
  protected async repairFromMirror<T>(
    key: string,
    options?: StorageOptions,
  ): Promise<T | undefined> {
    const mirrors = this.config.mirror;
    if (!mirrors?.length) return undefined;
    const primary = await this.selectAdapter(options?.storage);
    const physicalKey = this.resolveKey(key, options);
    for (const name of mirrors) {
      if (name === primary.name) continue;
      const mirror = this.adapters.get(name);
      if (!mirror) continue;
      try {
        const mirrorValue = await mirror.get(physicalKey);
        if (mirrorValue && verifyChecksum(mirrorValue.value, mirrorValue.checksum)) {
          await primary.set(physicalKey, mirrorValue); // read-repair the primary
          logger.warn(`Repaired corrupted key "${key}" from mirror "${name}"`);
          // Decode via the normal path now that the primary is valid again.
          return (await this.get<T>(key, { ...options, ignoreCorruption: false })) ?? undefined;
        }
      } catch (error) {
        logger.debug(`Mirror read-repair from "${name}" failed for "${key}":`, error);
      }
    }
    return undefined;
  }

  abstract get<T = unknown>(key: string, options?: StorageOptions): Promise<T | null>;
}
