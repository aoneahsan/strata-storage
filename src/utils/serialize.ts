/**
 * JSON for stored values, with dates, maps, sets, patterns and big integers kept
 */

import { isSafeKey, safeRegExp } from './safety';

/**
 * Serialize value to JSON with support for special types
 */
export function serialize(value: unknown): string {
  return JSON.stringify(value, (_, val) => {
    if (val instanceof Date) return { __type: 'Date', value: val.toISOString() };
    if (val instanceof RegExp) return { __type: 'RegExp', value: val.toString() };
    if (val instanceof Map) return { __type: 'Map', value: Array.from(val.entries()) };
    if (val instanceof Set) return { __type: 'Set', value: Array.from(val) };
    if (typeof val === 'bigint') return { __type: 'BigInt', value: val.toString() };
    return val;
  });
}

/**
 * Deserialize JSON with support for special types.
 *
 * Security: the reviver drops the prototype-pollution keys (`__proto__`,
 * `constructor`, `prototype`) by returning `undefined` for them, so parsing
 * untrusted JSON cannot smuggle a polluting key into the resulting object.
 * The reconstructed RegExp is built from a length-capped source to avoid
 * pathological patterns (see SAFE_REGEX_MAX_LENGTH).
 */
export function deserialize(json: string): unknown {
  return JSON.parse(json, (key, val) => {
    // Returning undefined from a reviver removes the property from the result.
    if (!isSafeKey(key)) return undefined;
    if (val && typeof val === 'object' && '__type' in val) {
      switch (val.__type) {
        case 'Date':
          return new Date(val.value);
        case 'RegExp': {
          const match =
            typeof val.value === 'string' ? val.value.match(/^\/(.*)\/([gimuy]*)$/) : null;
          return match ? safeRegExp(match[1], match[2]) : safeRegExp(String(val.value));
        }
        case 'Map':
          return new Map(val.value);
        case 'Set':
          return new Set(val.value);
        case 'BigInt':
          return BigInt(val.value);
      }
    }
    return val;
  });
}
