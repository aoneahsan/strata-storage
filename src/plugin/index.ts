/**
 * Strata Storage Capacitor Plugin
 * Main plugin registration and web implementation
 * This is now optional and only loaded when Capacitor adapters are used
 */

import { registerPlugin } from '@capacitor/core';
import type {
  StrataStoragePlugin,
  NativeStorageType,
  NativeGetOptions,
  NativeSetOptions,
  NativeRemoveOptions,
  NativeClearOptions,
  NativeKeysOptions,
  NativeSizeOptions,
  NativeSizeResult,
} from './definitions';
import type { StorageValue } from '@/types';

/**
 * Registers the native plugin on first use, through the app's own `@capacitor/core`.
 *
 * 🔴 Import `registerPlugin`; never read it from `window.Capacitor`. The native shell
 * injects that global WITHOUT `registerPlugin`, which only the JS package adds, so an app
 * that had not loaded the package yet saw every native store as unavailable.
 */
class LazyStrataStoragePlugin implements StrataStoragePlugin {
  private plugin?: StrataStoragePlugin;

  private getPlugin(): StrataStoragePlugin {
    this.plugin ??= registerPlugin<StrataStoragePlugin>('StrataStorage', {
      web: () => import('./web').then((m) => new m.StrataStorageWeb()),
    });
    return this.plugin;
  }

  async isAvailable(options: { storage: NativeStorageType }): Promise<{ available: boolean }> {
    return this.getPlugin().isAvailable(options);
  }

  async get(options: NativeGetOptions): Promise<{ value: StorageValue<unknown> | null }> {
    return this.getPlugin().get(options);
  }

  async set(options: NativeSetOptions): Promise<void> {
    return this.getPlugin().set(options);
  }

  async remove(options: NativeRemoveOptions): Promise<void> {
    return this.getPlugin().remove(options);
  }

  async clear(options: NativeClearOptions): Promise<void> {
    return this.getPlugin().clear(options);
  }

  async keys(options: NativeKeysOptions): Promise<{ keys: string[] }> {
    return this.getPlugin().keys(options);
  }

  async size(options: NativeSizeOptions): Promise<NativeSizeResult> {
    return this.getPlugin().size(options);
  }

  // Optional methods delegated to the underlying plugin
  get setKeychain() {
    return this.getPlugin().setKeychain;
  }

  get getKeychain() {
    return this.getPlugin().getKeychain;
  }

  get setEncryptedPreference() {
    return this.getPlugin().setEncryptedPreference;
  }

  get getEncryptedPreference() {
    return this.getPlugin().getEncryptedPreference;
  }

  get query() {
    return this.getPlugin().query;
  }

  get cleanupExpired() {
    return this.getPlugin().cleanupExpired;
  }

  get getUserDefaults() {
    return this.getPlugin().getUserDefaults;
  }

  get setUserDefaults() {
    return this.getPlugin().setUserDefaults;
  }
}

// Export the lazy-loading plugin
export const StrataStorage: StrataStoragePlugin = new LazyStrataStoragePlugin();

export * from './definitions';
