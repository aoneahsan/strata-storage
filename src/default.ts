/**
 * `strata-storage/default` — a ready-made shared instance.
 *
 * It lives in its own entry so that importing `strata-storage` builds nothing: an
 * app that makes its own store with `defineStorage()` does not carry this one too.
 *
 * @example
 * ```ts
 * import { storage } from 'strata-storage/default';
 * await storage.set('user', { id: 1 });
 * ```
 */
import { defineStorage } from './index';

/**
 * The shared instance. It initializes on first use. Persistent stores come first
 * so writes survive a reload; `memory` is the last resort (SSR, blocked storage).
 */
export const storage = defineStorage({
  defaultStorages: ['localStorage', 'indexedDB', 'sessionStorage', 'memory'],
});

/**
 * Initialize the shared instance and await readiness. Optional: every operation
 * waits for it anyway. Idempotent.
 */
export async function ensureInitialized(): Promise<void> {
  await storage.initialize();
}

export default storage;
