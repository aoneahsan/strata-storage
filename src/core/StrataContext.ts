/**
 * What every part of Strata shares: its settings, its stores, and how a key maps to one
 */

import type { StrataConfig, StorageAdapter, StorageType, Platform, StorageValue } from '@/types';

import { AdapterRegistry } from './AdapterRegistry';
import { isBrowser, isNode, isNativeApp, matchGlob } from '@/utils';
import { logger, setLogLevel, exposeLogLevelControls, type LogLevel } from '@/utils/logger';
import { StorageError } from '@/utils/errors';
// Encryption, compression and sync are loaded in initialize() only when the config turns them on, so a store
// that leaves them off does not carry their code in the consumer's bundle.
import type { EncryptionManager } from '@/features/encryption';
import type { CompressionManager } from '@/features/compression';
import type { SyncManager } from '@/features/sync';
import { TTLManager } from '@/features/ttl';
import { QueryEngine } from '@/features/query';

const VERBOSITY_TO_LEVEL: Record<'minimal' | 'normal' | 'verbose', LogLevel> = {
  minimal: 'warn',
  normal: 'info',
  verbose: 'debug',
};

export abstract class StrataContext {
  protected config: StrataConfig;
  protected registry: AdapterRegistry;
  protected defaultAdapter?: StorageAdapter;
  protected adapters: Map<StorageType, StorageAdapter> = new Map();
  protected readonly _platform: Platform;
  protected encryptionManager?: EncryptionManager;
  protected compressionManager?: CompressionManager;
  protected syncManager?: SyncManager;
  protected ttlManager?: TTLManager;
  protected readonly queryEngine = new QueryEngine();
  protected _initialized: boolean = false;
  protected _readyPromise?: Promise<void>;
  protected _autoBackupTimer?: ReturnType<typeof setInterval>;
  protected _ttlCleanupTimer?: ReturnType<typeof setInterval>;
  /** The caller named its stores, so a skipped one is worth a warning. */
  protected readonly hasExplicitStorages: boolean;
  protected readonly warnedStorages = new Set<StorageType>();

  constructor(config: StrataConfig = {}) {
    this.config = this.normalizeConfig(config);
    this.hasExplicitStorages = Boolean(config.defaultStorage || config.defaultStorages?.length);
    if (this.config.debug?.enabled) {
      setLogLevel(VERBOSITY_TO_LEVEL[this.config.debug.verbosity ?? 'normal']);
      exposeLogLevelControls();
    }
    this._platform = this.detectPlatform();
    this.registry = new AdapterRegistry();
  }

  /**
   * Check if Strata has been initialized
   */
  get isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Get the detected platform
   */
  get platform(): Platform {
    return this._platform;
  }

  /**
   * Web adapters that share their storage area with every other script on the
   * origin, and therefore take the instance-wide `keyPrefix`.
   *
   * Cookies are excluded deliberately: they already default to `strata_`, so
   * moving them would break existing cookies for no gain. IndexedDB and the Cache
   * API own a named store, memory owns its own Map, and the URL adapter already
   * prefixes its params — none of them can collide with another script's keys.
   */
  protected static readonly PREFIXED_WEB_ADAPTERS: ReadonlySet<string> = new Set([
    'localStorage',
    'sessionStorage',
  ]);

  /**
   * The configured options for one adapter, or undefined when it has none.
   *
   * For the shared-area web adapters this also resolves the 3.0.0 key prefix and
   * decides whether that adapter may adopt pre-3.0 unprefixed entries. Precedence,
   * and it lives only here:
   *
   *   1. `adapters.<name>.prefix` — the most specific thing the caller wrote
   *   2. `keyPrefix` — the instance-wide switch (`false` restores 2.x behaviour)
   *   3. the adapter's own constructor default (`DEFAULT_WEB_KEY_PREFIX`)
   */
  protected adapterConfigFor(name: StorageType): Record<string, unknown> | undefined {
    const raw = this.config.adapters?.[name as keyof NonNullable<StrataConfig['adapters']>];
    const explicit = typeof raw === 'object' && raw !== null ? { ...raw } : undefined;

    if (!StrataContext.PREFIXED_WEB_ADAPTERS.has(name)) return explicit;

    const resolved: Record<string, unknown> = explicit ?? {};

    // Only fill in the prefix when the caller did not name one for this adapter.
    if (resolved.prefix === undefined && this.config.keyPrefix !== undefined) {
      resolved.prefix = this.config.keyPrefix === false ? '' : this.config.keyPrefix;
    }

    // 🔴 Migration is enabled HERE and nowhere else — only for an adapter whose
    // prefix this instance resolved. A directly constructed adapter must never
    // adopt bare keys: `plugin/web.ts` builds a `strata_prefs_` instance beside
    // the main one, and if that adopted every unprefixed entry it found it would
    // take them from the instance they belong to.
    if (resolved.migrateLegacyKeys === undefined) {
      resolved.migrateLegacyKeys = this.config.migrateLegacyKeys !== false;
    }

    return resolved;
  }

  /** Push the configured options into an adapter synchronously. */
  protected applyAdapterConfig(adapter: StorageAdapter): void {
    const config = this.adapterConfigFor(adapter.name);
    if (!config || !adapter.configure) return;
    try {
      adapter.configure(config);
    } catch (error) {
      logger.warn(`Failed to configure ${adapter.name} adapter:`, error);
    }
  }

  // Private methods

  protected normalizeConfig(config: StrataConfig): StrataConfig {
    const normalized: StrataConfig = {
      platform: config.platform || this.detectPlatform(),
      ...config,
    };

    // Normalize the singular `defaultStorage` into `defaultStorages` so it is no
    // longer a silent no-op: it is prepended to (or seeds) the preference list.
    if (config.defaultStorage) {
      const existing = config.defaultStorages ?? [];
      normalized.defaultStorages = existing.includes(config.defaultStorage)
        ? existing
        : [config.defaultStorage, ...existing];
    }

    if (!normalized.defaultStorages || normalized.defaultStorages.length === 0) {
      // Persistent-first, matching the default `storage` singleton: prefer
      // durable backends so writes survive a reload, with sync-capable
      // localStorage ahead of async-only indexedDB, and volatile `memory` as the
      // last-resort fallback (SSR / no web storage). selectDefaultAdapter only
      // picks from adapters that are actually available, so unusable entries are
      // skipped. (A bare instance previously defaulted to memory-only, silently
      // contradicting the documented persistent-first behavior.)
      normalized.defaultStorages = ['localStorage', 'indexedDB', 'sessionStorage', 'memory'];
    }

    return normalized;
  }

  protected detectPlatform(): Platform {
    if (isBrowser()) return 'web';
    if (isNode()) return 'node';
    return 'web'; // Default to web
  }

  // --- Namespace + key helpers ----------------------------------------------

  /** Effective namespace for an operation: a per-call value wins over the
   * instance default (`config.namespace`). Empty strings are treated as none. */
  protected effectiveNamespace(options?: { namespace?: string }): string | undefined {
    const ns = options?.namespace ?? this.config.namespace;
    return ns && ns.length > 0 ? ns : undefined;
  }

  /**
   * Encode a namespace into an unambiguous physical-key prefix component.
   * `:` is a legal character in user keys, so a bare `${ns}:${key}` join lets
   * namespace `a` + key `b:c` collide with namespace `a:b` + key `c` (both
   * `a:b:c`), leaking keys across namespaces. Percent-encoding `:` (and the `%`
   * escape itself) in the namespace component removes the ambiguity while
   * leaving the user key — including any `:` — untouched. Namespaces without a
   * `:` are unchanged, so existing namespaced data keeps the same physical key.
   */
  protected encodeNamespace(ns: string): string {
    return ns.replace(/%/g, '%25').replace(/:/g, '%3A');
  }

  /** The physical-key prefix (with trailing `:`) for a namespace. */
  protected namespacePrefix(ns: string): string {
    return `${this.encodeNamespace(ns)}:`;
  }

  /** Map a logical key to the physical key actually stored (namespace-prefixed). */
  protected resolveKey(key: string, options?: { namespace?: string }): string {
    const ns = this.effectiveNamespace(options);
    return ns ? `${this.encodeNamespace(ns)}:${key}` : key;
  }

  /** Reduce physical keys to the logical keys owned by `ns`, then apply pattern. */
  protected scopeAndStripKeys(
    physicalKeys: string[],
    ns: string,
    pattern?: string | RegExp,
  ): string[] {
    const prefix = `${this.encodeNamespace(ns)}:`;
    const logical = physicalKeys
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length));
    return this.filterKeysByPattern(logical, pattern);
  }

  /** Pattern matcher mirroring BaseAdapter.filterKeys (prefix / glob / RegExp). */
  protected filterKeysByPattern(keys: string[], pattern?: string | RegExp): string[] {
    if (!pattern) return keys;
    if (pattern instanceof RegExp) return keys.filter((key) => pattern.test(key));
    if (!pattern.includes('*') && !pattern.includes('?')) {
      return keys.filter((key) => key.startsWith(pattern));
    }
    return keys.filter((key) => matchGlob(pattern, key));
  }

  protected static normalizeTimestamp(value: Date | number): number {
    return value instanceof Date ? value.getTime() : value;
  }

  /** Expiry check that works before the TTL manager exists (e.g. pre-init). */
  protected isItemExpired(value: StorageValue): boolean {
    if (this.ttlManager) return this.ttlManager.isExpired(value);
    return value.expires !== undefined && Date.now() > value.expires;
  }

  protected getDefaultStorages(): StorageType[] {
    // Only return adapters that are actually registered
    const registered = Array.from(this.registry.getAll().keys()).map((key) => String(key));

    // Prefer these storages in order if available (sync-capable localStorage
    // ahead of async-only indexedDB, mirroring normalizeConfig's default).
    const preferredOrder = ['localStorage', 'indexedDB', 'sessionStorage', 'memory'];
    const available = preferredOrder.filter((storage) => registered.includes(storage));

    // Always include memory as fallback if registered
    if (available.length === 0 && registered.includes('memory')) {
      return ['memory'];
    }

    return (available.length > 0 ? available : registered) as StorageType[];
  }

  protected async initializeAdapters(): Promise<void> {
    for (const [name, adapter] of this.registry.getAll()) {
      if (this.adapters.has(name)) continue;

      // Honor an explicit `adapters: { <name>: false }` opt-out.
      const rawConfig = this.config.adapters?.[name as keyof NonNullable<StrataConfig['adapters']>];
      if (rawConfig === false) continue;

      try {
        if (!(await adapter.isAvailable())) continue;
        await adapter.initialize(this.adapterConfigFor(name));
        this.adapters.set(name, adapter);
      } catch (error) {
        logger.warn(`Failed to initialize ${name} adapter:`, error);
      }
    }
  }

  /**
   * 🔴 `secure` is a promise, not a preference. Passing over it for the next name
   * in the list would put a value the caller asked to encrypt into a readable
   * store, with nothing to show for it. Refuse unless the config allows it.
   */
  protected assertSecureFallbackAllowed(problem?: string): void {
    const policy = this.config.allowInsecureFallback;
    if (policy === true || (policy === 'web' && !isNativeApp())) return;
    const reason =
      problem ??
      (this.registry.get('secure')
        ? 'this device reports it as unavailable'
        : "no adapter is registered for it (call registerCapacitorAdapters() from 'strata-storage/capacitor' first)");
    throw new StorageError(
      `Encrypted storage ("secure") was requested, but ${reason}. Refusing to use an unencrypted ` +
        `store instead. Set allowInsecureFallback to 'web' (browsers only) or true to permit that.`,
    );
  }

  /** Say once, per name, that a requested store was skipped because nothing registered it. */
  protected warnUnregistered(preferred: StorageType[], used: StorageType): void {
    if (!this.hasExplicitStorages) return;
    for (const name of preferred.slice(0, preferred.indexOf(used))) {
      const optedOut =
        this.config.adapters?.[name as keyof NonNullable<StrataConfig['adapters']>] === false;
      if (optedOut || this.registry.get(name) || this.warnedStorages.has(name)) continue;
      this.warnedStorages.add(name);
      const fix = ['preferences', 'sqlite', 'secure', 'filesystem'].includes(name)
        ? "call registerCapacitorAdapters(storage) from 'strata-storage/capacitor'"
        : 'register its adapter with registerAdapter()';
      logger.warn(
        `Storage "${name}" has no registered adapter; using "${used}" instead. To use it, ${fix}.`,
      );
    }
  }

  protected selectDefaultAdapter(): void {
    // Cleared first: a selection that throws must not leave an earlier pick in use.
    this.defaultAdapter = undefined;
    const preferred = this.config.defaultStorages ?? this.getDefaultStorages();
    for (const name of preferred) {
      const adapter = this.adapters.get(name);
      if (adapter) {
        this.warnUnregistered(preferred, name);
        this.defaultAdapter = adapter;
        return;
      }
      if (name === 'secure') this.assertSecureFallbackAllowed();
    }

    // Fall back to any initialized adapter so a misconfigured preference list
    // still yields a usable default instead of leaving the instance unusable.
    const fallback = this.adapters.values().next().value;
    if (fallback) {
      this.defaultAdapter = fallback;
    }
  }

  protected async selectAdapter(storage?: StorageType | StorageType[]): Promise<StorageAdapter> {
    await this.ensureReady();

    if (!storage) {
      if (!this.defaultAdapter) {
        throw new StorageError('No default adapter available');
      }
      return this.defaultAdapter;
    }

    const storages = Array.isArray(storage) ? storage : [storage];

    for (const s of storages) {
      const adapter = this.adapters.get(s);
      if (adapter) return adapter;
      // A list that puts `secure` first is held to the same rule as the default;
      // a registered store still gets its chance to start below.
      if (s === 'secure') break;
    }

    // Not started yet: walk the list again in order, starting what is registered.
    for (const s of storages) {
      const started = this.adapters.get(s);
      if (started) return started;
      const adapter = this.registry.get(s);
      if (adapter && (await adapter.isAvailable())) {
        // Pass the adapter's configured options — initializing bare here dropped
        // the prefix for any adapter first reached through this path.
        await adapter.initialize(this.adapterConfigFor(s));
        this.adapters.set(s, adapter);
        return adapter;
      }
      if (s === 'secure' && storages.length > 1) this.assertSecureFallbackAllowed();
    }

    throw new StorageError(`No available adapter found for storage types: ${storages.join(', ')}`);
  }

  /** Start the instance if it has not started yet. */
  protected abstract ensureReady(): Promise<void>;
}
