/**
 * Export, import, snapshots and automatic backups
 */

import type { StorageOptions, ExportOptions, ImportOptions, StorageValue } from '@/types';

import { deepMerge, isObject, isValidKey } from '@/utils';
import { logger } from '@/utils/logger';
import { StorageError, IntegrityError } from '@/utils/errors';
import { computeChecksum, verifyChecksum } from '@/features/integrity';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.

import { StrataQueries } from './StrataQueries';

export abstract class StrataTransfer extends StrataQueries {
  /**
   * Export storage data
   */
  async export(options?: ExportOptions): Promise<string> {
    const data: Record<string, unknown> = {};
    const opts: StorageOptions | undefined = options?.storage
      ? { storage: options.storage }
      : undefined;
    const keys = options?.keys || (await this.keys(undefined, opts));

    for (const key of keys) {
      if (options?.includeMetadata) {
        // Read the full wrapper from the targeted adapter (physical key).
        const adapter = await this.selectAdapter(options?.storage);
        const storageValue = await adapter.get(this.resolveKey(key, opts));
        if (storageValue) data[key] = storageValue;
      } else {
        const value = await this.get(key, opts);
        if (value !== null) data[key] = value;
      }
    }

    const format = options?.format || 'json';
    if (format === 'json') {
      return JSON.stringify(data, null, options?.pretty ? 2 : 0);
    }

    throw new StorageError(`Export format ${format} not supported`);
  }

  /** Detect a full StorageValue wrapper (e.g. from export({ includeMetadata })). */
  protected isStorageValueWrapper(value: unknown): value is StorageValue {
    if (!isObject(value)) return false;
    return (
      'value' in value && typeof value.created === 'number' && typeof value.updated === 'number'
    );
  }

  /**
   * Import storage data
   */
  async import(data: string, options?: ImportOptions): Promise<void> {
    const format = options?.format || 'json';

    if (format !== 'json') {
      throw new StorageError(`Import format ${format} not supported`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      throw new StorageError('Cannot import: data is not valid JSON');
    }
    if (!isObject(parsed)) {
      throw new StorageError('Cannot import: expected a JSON object of key/value pairs');
    }

    const opts: StorageOptions | undefined = options?.storage
      ? { storage: options.storage }
      : undefined;

    for (const [key, value] of Object.entries(parsed)) {
      // Never write a prototype-pollution / invalid key, and never let it reach
      // deepMerge below (isValidKey also rejects __proto__/constructor/prototype).
      if (!isValidKey(key)) continue;

      const exists = await this.has(key, opts);

      // A full StorageValue wrapper (from export({ includeMetadata })) is written
      // straight to the adapter so its TTL/tags/metadata/flags survive — routing
      // it through set() would wrap the wrapper and corrupt the shape.
      if (this.isStorageValueWrapper(value)) {
        if (!exists || options?.overwrite) {
          const adapter = await this.selectAdapter(options?.storage);
          await adapter.set(this.resolveKey(key, opts), value);
        }
        continue;
      }

      if (!exists || options?.overwrite) {
        await this.set(key, value, opts);
      } else if (options?.merge) {
        const existing = await this.get(key, opts);
        if (options.merge === 'deep' && typeof existing === 'object' && typeof value === 'object') {
          // Use deep merge utility for proper nested object merging.
          // deepMerge itself strips prototype-pollution keys defensively.
          const merged = deepMerge(
            existing as Record<string, unknown>,
            value as Record<string, unknown>,
          );
          await this.set(key, merged, opts);
        } else {
          await this.set(key, value, opts);
        }
      }
    }
  }

  /**
   * Create a portable, integrity-verified snapshot of all stored data. The
   * returned string embeds a manifest (version, timestamp, checksum) so
   * restore() can detect a corrupted backup. Pair with config.autoBackup for
   * scheduled snapshots.
   */
  async snapshot(options?: ExportOptions): Promise<string> {
    const payload = await this.export({ includeMetadata: true, ...options });
    const manifest = {
      __strataSnapshot: 1 as const,
      createdAt: Date.now(),
      checksum: computeChecksum(payload),
      payload,
    };
    return JSON.stringify(manifest);
  }

  /**
   * Restore data from a snapshot() string. Validates the manifest checksum and
   * throws IntegrityError if the backup is corrupted. A raw export string (no
   * manifest) is also accepted.
   */
  async restore(snapshot: string, options?: ImportOptions): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(snapshot);
    } catch {
      throw new IntegrityError('Cannot restore: snapshot is not valid JSON');
    }

    const manifest = parsed as { __strataSnapshot?: number; checksum?: string; payload?: string };

    // A plain export string (no manifest) — import directly.
    if (!manifest || manifest.__strataSnapshot === undefined) {
      await this.import(snapshot, { overwrite: true, ...options });
      return;
    }

    if (
      typeof manifest.payload !== 'string' ||
      typeof manifest.checksum !== 'string' ||
      !verifyChecksum(manifest.payload, manifest.checksum)
    ) {
      throw new IntegrityError('Cannot restore: snapshot checksum mismatch (backup is corrupted)');
    }

    // Snapshots embed full value wrappers (metadata + checksum), so write them
    // back directly — going through set() would re-wrap them and lose TTL, tags,
    // encryption flags, and checksums.
    let data: unknown;
    try {
      data = JSON.parse(manifest.payload);
    } catch {
      throw new IntegrityError('Cannot restore: snapshot payload is not valid JSON');
    }
    if (!isObject(data)) {
      throw new IntegrityError('Cannot restore: snapshot payload is not an object');
    }
    const adapter = await this.selectAdapter(options?.storage);
    for (const [key, wrapper] of Object.entries(data)) {
      // Skip prototype-pollution / invalid keys; never use them as a storage key.
      if (!isValidKey(key)) continue;
      // Snapshots have no per-call namespace; the instance-level namespace (if
      // any) is applied via resolveKey().
      await adapter.set(this.resolveKey(key), wrapper as StorageValue);
    }
  }

  protected startAutoBackup(): void {
    const cfg = this.config.autoBackup;
    if (!cfg?.interval) return;
    const backupKey = cfg.key ?? '__strata_backup__';
    this._autoBackupTimer = setInterval(() => {
      void (async () => {
        try {
          // Exclude the backup key itself so each snapshot doesn't nest the
          // previous backup (which would grow without bound).
          const keys = (await this.keys()).filter((key) => key !== backupKey);
          const snap = await this.snapshot({ keys });
          await this.set(backupKey, snap, { storage: cfg.storage });
        } catch (error) {
          logger.warn('Auto-backup failed:', error);
        }
      })();
    }, cfg.interval);
    (this._autoBackupTimer as { unref?: () => void }).unref?.();
  }
}
