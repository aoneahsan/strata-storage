# strata-storage — Reported Issues (open queue)

The ONE place consumers/agents report strata-storage issues for the owner to fix HERE (in this package).
**Open entries only** — each one a `### ISSUE-NN — <title>` section with full detail (symptom, verbatim
errors, repro, affected version, root cause if diagnosed, reporter project + date). On fixing: MOVE the
entry to `docs/RESOLVED-ISSUES.md` (add resolution date + the fixing npm version) and mirror any
consumer-relevant guidance into the docs. External reporters may also use GitHub Issues; entries here are
the authoritative fix queue. Fleet rule: `~/.claude/rules/project-issue-reporting.md` (owner machines).

🔴 **The next issue is `ISSUE-37`.** Numbers are never reused, even after an entry is archived — the next
id is one past the highest that has ever existed in either file. `ISSUE-09` was briefly assigned twice
(2026-08-25 LabFlow/ClearHire and 2026-09-01 Trizlink); the later filing was renumbered to `ISSUE-10`
when both were resolved.

---

## Open

### ISSUE-36 — The docs don't say that `allowBackup="false"` doesn't stop a phone-to-phone transfer

**Status:** OPEN (docs) · **Reported:** 2026-12-25 from AChat (found while moving to 5.0.1) · **Affects:** the Android setup pages
and `AI-INTEGRATION-GUIDE.md`

**Symptom** — An app that sets `android:allowBackup="false"` and targets Android 12 (API 31) or later still has its files copied, on phones of some manufacturers, when its
user sets up a new phone over a cable or Wi-Fi. What Strata keeps in the encrypted store travels as sealed data, while the key stays in
the old phone's Keystore, so on the new phone every read rejects with "The encryption key is not on this device". What an app keeps in
the WebView's IndexedDB or `localStorage` travels readable.

**Root cause** — From API 31 on, `allowBackup="false"` only switches off cloud backup on some manufacturers' devices; a device-to-device
transfer is controlled by `android:dataExtractionRules` (`<device-transfer>`). None of our pages mentions it.

**Suggested fix** — In the Android setup page and the integration guide: a `res/xml/data_extraction_rules.xml` that excludes `root`, `file`,
`database`, `sharedpref` and `external` under both `<cloud-backup>` and `<device-transfer>`, the `android:dataExtractionRules` attribute, and
one sentence on what happens without it. AChat has done exactly that.

### ISSUE-35 — No code tells "the key is gone for good" from a read that failed this once

**Status:** OPEN · **Reported:** 2026-12-25 from AChat · **Affects:** 5.0.0, 5.0.1; `src/utils/errors.ts:167-181`,
`src/adapters/capacitor/SecureAdapter.ts:78`, `android/src/main/java/com/strata/storage/KeystoreCipher.java:65-66`

**Symptom** — Every failed read from the encrypted store is a `StorageReadError` with the code `STORAGE_READ_FAILED`. A Keystore that is
busy for a moment and a key that will never come back (restored files on a new phone, a cleared Keystore) look the same. An app should
answer them differently: try again in the first case, start over and say so in the second. Today it can only compare the text of
`cause.message`.

**Repro** — Android: `set('a', 1, { storage: 'secure' })`, remove the Strata aliases from the Keystore, start the app again,
`get('a', { storage: 'secure' })` rejects with `STORAGE_READ_FAILED`. The same call while the Keystore answers with a `ProviderException`
rejects with the same code.

**Root cause** — `KeystoreCipher.open(false)` throws a plain `GeneralSecurityException("The encryption key is not on this device")` and the
plugin passes only the text on (`StrataStoragePlugin.java:197`), so nothing typed reaches JavaScript.

**Suggested fix** — An own exception for the missing key, its own code in `call.reject(message, code, …)`, and on `StorageReadError` a field
such as `reason: 'key-missing' | 'damaged' | 'unavailable'`. `clear()` should then also work when the key is gone: a namespaced clear lists
the keys first (see ISSUE-34) and can't, so an app can't even empty its own store and start over.

### ISSUE-34 — `keys()` on IndexedDB reads every stored value, one transaction each, and a namespaced `clear()` goes through it

**Status:** OPEN · **Reported:** 2026-12-25 from AChat · **Affects:** 5.0.1 and earlier, `src/adapters/web/IndexedDBAdapter.ts:266-289`,
`src/core/BaseAdapter.ts:143-150`, `src/core/StrataValues.ts:338-400`

**Symptom** — `keys()` asks for all key names at once and then calls `get()` for each of them, only to leave out expired ones. With a few
thousand stored messages that is a few thousand transactions, one after the other, each reading a whole value. `clear()` with a namespace
(also the default one of `defineStorage({ namespace })`) lists the keys that way and then removes them one by one.

**Repro** — `defineStorage({ namespace: 'app' })`, store 5,000 values of a few kilobytes with `{ storage: 'indexedDB' }`, then time
`await storage.keys({ storage: 'indexedDB' })` and `await storage.clear({ storage: 'indexedDB' })`.

**Root cause** — `isListable(key)` needs only the expiry time, but it goes through `get(key)`.

**Suggested fix** — One cursor (or `getAllKeys()` beside `getAll()`) in one transaction that looks at `expires` alone, and for a namespaced
clear one `readwrite` transaction with `store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))`.

### ISSUE-33 — six options are accepted and never read

**Status:** OPEN, marked `@deprecated` in 5.0.1; removal belongs to the next major version ·
**Found:** 2026-12-24 while translating the docs · **Affects:** 5.0.0 and earlier, `src/types/index.ts`

`native`, the top-level `cache`, `performance`, `debug.logOperations`, `debug.logPerformance` and `sync.interval` are in
`StrataConfig`, and no code reads them. The docs showed three of them in examples; those examples are corrected.

**Fix:** `@deprecated` now, so editors say it; remove them in the next major version.

---

Before this entry, all ten filed issues were resolved and recorded in
[`docs/RESOLVED-ISSUES.md`](./RESOLVED-ISSUES.md). The last six — `ISSUE-01`, `06`, `07`, `08`, `09` and
`10`, reported by LabFlow, ClearHire, HabitForge, LifeWell and Trizlink — were closed together in
**`2.9.0`** on 2026-09-01, each verified by driving the reporter's own repro in a real browser against
published `2.8.5` and then against the release.

**Known and deliberate, not a defect:** since `2.9.0` a web adapter identifies its own data by shape, so a
key written to the same storage area by anything other than this library is invisible to `keys()` by
design. `setLogLevel('debug')` reports each skip with its key and reason. The related **3.0.0** work — a
real default key prefix with migrate-on-read and an opt-out — is tracked in the root
[`PENDING-TASKS.md`](../PENDING-TASKS.md) as `TASK-001`, not here: it is planned work, not a reported bug.

**Last updated:** 2026-10-31 (ISSUE-15 resolved in 3.1.4). Earlier: 2026-10-21 (ISSUE-14 resolved in 3.1.1). Earlier: 2026-09-23 (ISSUE-11 filed from the fleet package baseline). Earlier 2026-09-01 (queue emptied — all six open entries fixed in 2.9.0 and moved to
`docs/RESOLVED-ISSUES.md`; the duplicate `ISSUE-09` renumbered to `ISSUE-10` on the way out.)
