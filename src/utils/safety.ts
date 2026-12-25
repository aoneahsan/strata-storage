/**
 * Guards for keys and patterns that come from outside
 */

import { ValidationError } from './errors';

/**
 * Keys that must never be copied during a merge/assign of untrusted data —
 * setting them can pollute `Object.prototype` (prototype pollution).
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Check whether a key is safe to copy into a target object. Rejects the keys
 * that prototype-pollution payloads use (`__proto__`, `constructor`,
 * `prototype`). Use whenever merging/assigning keys from untrusted JSON.
 */
export function isSafeKey(key: string): boolean {
  return !FORBIDDEN_KEYS.has(key);
}

/**
 * Maximum length of a regex source string we are willing to compile from
 * caller-supplied input (glob patterns, `$regex` query operands, deserialized
 * RegExp). A hard cap is the simplest robust mitigation against catastrophic
 * backtracking (ReDoS): an attacker cannot supply an arbitrarily long pattern
 * that takes exponential time to match. 1000 chars comfortably fits every
 * legitimate key glob / field regex while bounding worst-case work.
 *
 * NOTE: This caps pattern LENGTH, not matching complexity. A short pattern can
 * still backtrack pathologically (e.g. `(a+)+$`). The JS RegExp engine has no
 * timeout, so callers passing patterns from fully untrusted sources should
 * validate them, prefer literal/prefix matching, or run matching off the main
 * thread. Strata never builds a RegExp from a value it stores itself.
 */
export const SAFE_REGEX_MAX_LENGTH = 1000;

/**
 * Construct a RegExp from a possibly-untrusted source with two safety guards:
 * 1. The source length is capped at {@link SAFE_REGEX_MAX_LENGTH} — an
 *    over-long pattern is rejected up front instead of being compiled.
 * 2. Compilation is wrapped so an invalid pattern throws a clear, typed error
 *    rather than leaking a raw `SyntaxError`.
 *
 * This does NOT alter matching semantics for valid, reasonably-sized patterns —
 * the resulting RegExp behaves identically to `new RegExp(source, flags)`.
 *
 * @throws {ValidationError} if the source exceeds the length cap or is invalid.
 */
export function safeRegExp(source: string, flags?: string): RegExp {
  if (source.length > SAFE_REGEX_MAX_LENGTH) {
    throw new ValidationError('Regular expression pattern is too long', {
      length: source.length,
      max: SAFE_REGEX_MAX_LENGTH,
    });
  }
  try {
    return new RegExp(source, flags);
  } catch (error) {
    throw new ValidationError('Invalid regular expression pattern', {
      pattern: source,
      cause: error instanceof Error ? error.message : String(error),
    });
  }
}
