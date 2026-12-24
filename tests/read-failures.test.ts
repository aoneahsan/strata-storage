/**
 * The cases where Strata used to answer calmly while a person's data was unreachable or unencrypted.
 * None of them shows in a type check, a lint run or a green build.
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineStorage, IndexedDBAdapter, CacheAdapter, Strata } from '../dist/index.js';
import {
  FilesystemAdapter,
  PreferencesAdapter,
  SecureAdapter,
  SqliteAdapter,
  StrataStorage,
} from '../dist/capacitor.js';

const entry = (value: unknown) => ({ value, created: 1, updated: 1 });

/** Just enough of localStorage for a store that must not receive a secret. */
function memoryArea(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
  };
}

let area: Storage;

beforeEach(() => {
  area = memoryArea();
  vi.stubGlobal('window', {
    localStorage: area,
    indexedDB: new IDBFactory(),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  vi.stubGlobal('localStorage', area);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a failed native read (ISSUE-29)', () => {
  const adapters = [SecureAdapter, PreferencesAdapter, SqliteAdapter, FilesystemAdapter] as const;

  it.each(adapters.map((Adapter) => [new Adapter().name, Adapter] as const))(
    '%s rejects instead of answering "nothing stored"',
    async (name, Adapter) => {
      vi.spyOn(StrataStorage, 'get').mockRejectedValue(new Error('key store locked'));
      await expect(new Adapter().get('session')).rejects.toMatchObject({
        code: 'STORAGE_READ_FAILED',
        details: { key: 'session', storage: name },
      });
    },
  );

  it.each(adapters.map((Adapter) => [new Adapter().name, Adapter] as const))(
    '%s still answers null when nothing is stored',
    async (_name, Adapter) => {
      vi.spyOn(StrataStorage, 'get').mockResolvedValue({ value: null });
      await expect(new Adapter().get('session')).resolves.toBeNull();
    },
  );

  it('does not block the write that repairs a damaged entry', async () => {
    vi.spyOn(StrataStorage, 'get').mockRejectedValue(new Error('damaged'));
    const set = vi.spyOn(StrataStorage, 'set').mockResolvedValue(undefined);
    const adapter = new PreferencesAdapter();
    // `subscribe` is refused for this store; attach the way Strata's own listeners do.
    (adapter as unknown as { eventEmitter: { on(e: string, f: () => void): void } }).eventEmitter.on(
      'change',
      () => undefined,
    );
    await adapter.set('session', entry('fresh'));
    expect(set).toHaveBeenCalledOnce();
  });
});

describe('asking for the encrypted store (ISSUE-28)', () => {
  it('refuses to put the value in localStorage when nothing registered it', async () => {
    const storage = defineStorage({ defaultStorages: ['secure', 'localStorage'] });
    await expect(storage.set('token', 'x')).rejects.toThrow(/registerCapacitorAdapters/);
    expect(() => storage.setSync('token', 'x')).toThrow(/unencrypted/);
    await expect(
      defineStorage().set('token', 'x', { storage: ['secure', 'localStorage'] }),
    ).rejects.toThrow(/unencrypted/);
    expect(area.length).toBe(0);
  });

  it("allowInsecureFallback 'web' permits a browser and still refuses inside an app", async () => {
    const config = {
      defaultStorages: ['secure', 'localStorage'],
      allowInsecureFallback: 'web',
    } as const;
    const make = () => defineStorage({ ...config, defaultStorages: [...config.defaultStorages] });
    await make().set('token', 'x');
    expect(area.length).toBe(1);

    area.clear();
    (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true };
    await expect(make().set('token', 'x')).rejects.toThrow(/unencrypted/);
    expect(area.length).toBe(0);
  });

  it('warns once about any other store nothing registered', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const storage = defineStorage({ defaultStorages: ['preferences', 'localStorage'] });
    await storage.set('theme', 'dark');
    await storage.refreshAdapters();
    const said = warn.mock.calls.filter((call) => call.join(' ').includes('"preferences"'));
    expect(said).toHaveLength(1);
  });
});

describe('a handle closed by another tab (ISSUE-27)', () => {
  it('IndexedDB reopens after the database is deleted elsewhere', async () => {
    const adapter = new IndexedDBAdapter();
    await adapter.set('draft', entry('one'));
    await new Promise<void>((resolve, reject) => {
      const request = window.indexedDB.deleteDatabase('StrataStorage');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('the open connection blocked the delete'));
    });
    await expect(adapter.get('draft')).resolves.toBeNull();
    await adapter.set('draft', entry('two'));
    await expect(adapter.get('draft')).resolves.toMatchObject({ value: 'two' });
    await adapter.close();
  });

  it('IndexedDB reopens after the browser closes the connection without telling it', async () => {
    const adapter = new IndexedDBAdapter();
    await adapter.set('draft', entry('one'));
    (adapter as unknown as { db: IDBDatabase }).db.close();
    await expect(adapter.get('draft')).resolves.toMatchObject({ value: 'one' });
    await adapter.close();
  });

  it('Cache reopens after the cache is deleted elsewhere', async () => {
    const gone = () => Object.assign(new Error('Entry was not found.'), { name: 'NotFoundError' });
    const stale = { match: vi.fn().mockRejectedValue(gone()) };
    const live = { match: vi.fn().mockResolvedValue(new Response(JSON.stringify(entry('kept')))) };
    const open = vi.fn().mockResolvedValueOnce(stale).mockResolvedValue(live);
    vi.stubGlobal('caches', { open });
    (window as unknown as { caches: unknown }).caches = { open };
    await expect(new CacheAdapter().get('draft')).resolves.toMatchObject({ value: 'kept' });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe('importing the package (ISSUE-19)', () => {
  it('the main entry exports no ready-made instance', async () => {
    const main: Record<string, unknown> = await import('../dist/index.js');
    expect(Object.values(main).some((value) => value instanceof Strata)).toBe(false);
  });
});
