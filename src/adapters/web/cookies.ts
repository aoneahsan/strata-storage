/**
 * Reading and writing `document.cookie`
 */

import { StorageError } from '@/utils/errors';

/**
 * Cookie options.
 *
 * NOTE: `HttpOnly` is intentionally absent. The `HttpOnly` attribute can only be
 * set by a server via the `Set-Cookie` response header — JavaScript writing to
 * `document.cookie` cannot mark a cookie HttpOnly (by design, since HttpOnly
 * cookies are invisible to `document.cookie`). Cookies written by this adapter
 * are therefore always readable by client-side script; do not store secrets in
 * the cookie adapter — use the secure adapter (Keychain/Keystore) instead.
 */
export interface CookieOptions {
  domain?: string;
  path?: string;
  secure?: boolean;
  sameSite?: 'strict' | 'lax' | 'none';
  maxAge?: number; // Seconds
}

/**
 * Whether the current page is served over a secure (https) context. Used to
 * auto-apply the `Secure` cookie attribute without breaking local http dev.
 */
function isSecureContext(): boolean {
  if (typeof window !== 'undefined' && typeof window.isSecureContext === 'boolean') {
    return window.isSecureContext;
  }
  if (typeof location !== 'undefined') {
    return location.protocol === 'https:';
  }
  return false;
}

/**
 * Get a cookie value
 */
export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const nameEQ = name + '=';
  const cookies = document.cookie.split(';');

  for (const cookie of cookies) {
    const trimmed = cookie.trim();
    if (trimmed.indexOf(nameEQ) === 0) {
      return trimmed.substring(nameEQ.length);
    }
  }

  return null;
}

/**
 * Set a cookie
 */
export function setCookie(name: string, value: string, options: CookieOptions = {}): void {
  if (typeof document === 'undefined') return;

  // The value is percent-encoded by the caller, but the NAME is written raw —
  // reject cookie-control characters in it so a crafted key cannot inject
  // extra attributes (`; Path=/`) or additional cookies (`; evil=1`).
  const hasControlChar = [...name].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
  if (/[;=,\s]/.test(name) || hasControlChar) {
    throw new StorageError(`Invalid cookie name "${name}": contains forbidden characters`);
  }

  let cookie = `${name}=${value}`;

  if (options.maxAge !== undefined) {
    cookie += `; max-age=${options.maxAge}`;
  }

  if (options.domain) {
    cookie += `; domain=${options.domain}`;
  }

  if (options.path) {
    cookie += `; path=${options.path}`;
  }

  // Determine the effective Secure flag:
  //  - honor an explicit `secure` option (never weaken `secure: false`),
  //  - otherwise auto-enable on a secure (https) context,
  //  - and always enable for SameSite=None, which browsers require to be Secure.
  const secure = options.secure ?? (isSecureContext() || options.sameSite === 'none');
  if (secure) {
    cookie += '; secure';
  }

  if (options.sameSite) {
    cookie += `; samesite=${options.sameSite}`;
  }

  document.cookie = cookie;
}

/**
 * Get all cookies as key-value pairs
 */
export function getAllCookies(): Array<[string, string]> {
  if (typeof document === 'undefined') return [];

  const cookies: Array<[string, string]> = [];
  const cookieStrings = document.cookie.split(';');

  for (const cookie of cookieStrings) {
    const trimmed = cookie.trim();
    const eqIndex = trimmed.indexOf('=');

    if (eqIndex > 0) {
      const name = trimmed.substring(0, eqIndex);
      const value = trimmed.substring(eqIndex + 1);
      cookies.push([name, value]);
    }
  }

  return cookies;
}
