# strata-storage — Resolved Issues (history)

Entries move here from `docs/REPORTED-ISSUES.md` when fixed — resolution date + the fixing npm version
added, original detail kept, never deleted. Fleet rule: `~/.claude/rules/project-issue-reporting.md`
(owner machines).

---

### ISSUE-32 — every encrypted write leaves a derived key in memory

**Status:** RESOLVED · **Found:** 2026-12-24 in the product audit (F-SEC-011) · **Affects:** 5.0.0 and earlier, `src/features/encryption.ts`

Both key caches are keyed by salt, and every write makes a new salt. A page that writes 1,000 encrypted values keeps 1,000 keys
until it closes. Nothing is exposed; it is memory only. Reading the same record again does use the cache.

**Fix:** keep the newest 100 keys per cache.

**Resolved:** 2026-12-25 · **Fixed in:** 5.0.1.

### ISSUE-17 — the docs site uses blue `#2563eb`, not the website's Signal Coral
- **Found:** 2026-11-03. The entry's three README and record points were corrected in 5.0.0; this one is left.
- **Fix:** theme the docs site from the website tokens. **Priority:** low.

**Resolved:** 2026-12-24 · **Fixed in:** docs `6b5a967`: `src/css/custom.css` takes the website's brand scale, canvas, ink and lines in both themes. Live with the next docs release.

### ISSUE-18 — the website writes around Strata and states sessionStorage history wrongly
- **Found:** 2026-11-03, while capturing the LinkedIn cards (live stratastorage.aoneahsan.com).
- **What:** (1) `strata-storage-website/src/stores/theme-store.ts:101` persists `strata-storage-theme` straight to localStorage
  on every visit, outside Strata (the site's own rule is that nothing else touches storage); (2) the home migration
  section and the 3.0.0 changelog say sessionStorage keys used `strata:` since 3.0, true only from 3.1.0 (ISSUE-13);
  (3) `public/favicon.svg` and `public/strata-logo.svg` are the old indigo mark; (4) the site's "Not the right tool
  when" list has 3 items, the README 4.
- **Fix:** route the theme store through Strata (or remove it), correct the two texts, replace the old marks, align the
  list. **Priority:** medium (1), low (2)–(4).

**Resolved:** 2026-12-24 · **Fixed in:** website `b21dd96`: (1) the theme store had no user left and is deleted; (2) five texts now say localStorage since 3.0 and sessionStorage since 3.1; (3) the marks were replaced on 2026-11-10; (4) the list has the README's four items. Live with the next website release.

### ISSUE-24 — The brand kit README still calls older marks live

**Status:** RESOLVED · **Reported:** 2026-11-27 from the product PDF series · **Affects:** `brand-kit/README.md`

**Symptom.** The kit README still lists older marks as the ones in use; they were replaced on 10 Nov (favicon, docs logo) and by 16 Nov (package README).

**Suggested fix.** Update the "live marks" list in the kit README to what ships now.

**Resolved:** 2026-12-24 · **Fixed in:** website `b21dd96`: the kit README names the marks that ship now.

### ISSUE-26 — /about shows a different header menu, and the brand files have no public download

**Status:** RESOLVED · **Reported:** 2026-11-27 from the product PDF series (point-of-view batches 2–11) · **Affects:** `strata-storage-website` (`/about` header), the brand kit

**Symptom.** `https://stratastorage.aoneahsan.com/about` shows a different header menu from the home page. The brand files have no public download, so a writer or partner can't get the mark.

**Suggested fix.** Use the shared header on `/about`; publish a brand download (SVG and PNG lockups) on the website or the docs.

**Resolved:** 2026-12-24 · **Fixed in:** website `b21dd96`: the home page uses the same menu as every other page, and `/about` offers the logos as SVG, PNG and ZIP. Live with the next website release.

### ISSUE-30 — the iOS storage classes mark methods `@objc` that Objective-C cannot represent

**Status:** RESOLVED · **Found:** 2026-12-24 while fixing ISSUE-29 · **Affects:** 4.0.1 and earlier, `ios/Plugin/*Storage.swift`

Throwing methods that return `Bool` or an optional, and methods that return a tuple, cannot be `@objc`; the Swift compiler
rejects them. Only the Swift plugin calls these classes.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`: the attribute is gone from the members. 🔴 Found by reading, and not
compiled: there is no Swift toolchain on the release machine.

### ISSUE-31 — native stores report "unavailable" for good when `@capacitor/core` is not loaded first

**Status:** RESOLVED · **Found:** 2026-12-24 in the ISSUE-11 upgrade test · **Affects:** 4.0.1 and earlier, `src/plugin/index.ts`

The plugin was looked up on `window.Capacitor.registerPlugin`. The native shell injects that global without
`registerPlugin`; only the JS package adds it. An app that had not loaded the package yet got a stand-in that answers
"unavailable", kept for the life of the page, and its values went to the next store in the list.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`: the `/capacitor` entry imports `registerPlugin` from its peer.

### ISSUE-29 — On a phone, a read that FAILED answers "nothing stored"

**Status:** RESOLVED · **Reported:** 2026-12-23 from a consumer's Android app · **Affects:** 4.0.1 (the latest), all four native adapters: `SecureAdapter`, `PreferencesAdapter`, `SqliteAdapter`, `FilesystemAdapter`

**Symptom.** `await storage.get('session')` resolves to `null` both when nothing was ever stored and when the phone could
not read what is there (key store locked after a restart, a damaged key, the bridge failing). An app that takes `null` as
"signed out" then signs a person out, or clears data it believes has no owner, over a read that would have worked a
moment later. `set` and `remove` on the same adapters do throw, so only reads hide the fault.

**Repro.** Make the plugin's `get` reject (`window.Capacitor.nativePromise` or a mocked `StrataStorage.get`) for a key
that holds a value: `storage.get(key)` resolves to `null`, and the only trace is a line in the log.

**Cause.** `src/adapters/capacitor/SecureAdapter.ts:78`, `PreferencesAdapter.ts:78`, `SqliteAdapter.ts:138`, `FilesystemAdapter.ts:78`: the `catch` logs and
returns `null`. The web adapters were not checked for the same shape.

**Suggested fix.** Throw a `StorageError` whose code says the read failed, as `set`, `remove`, `keys` and `size` in the
same files already do. That changes what a caller sees, so it belongs in a major, or behind a config switch until one.
`null` then means "nothing stored" and nothing else. A test per native adapter: a rejecting plugin makes `get` reject.

**Workaround in use.** The app writes a small "the encrypted store was used" note in Preferences. At start it does a real
write, read and delete against each native adapter, and when the note is there but the store cannot be opened it treats
the account as unread, not as signed out.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. Failed reads reject with `StorageReadError` on all four native adapters, and on `localStorage`, `sessionStorage` and the Cache API, which had the same fault. The Android and iOS layers report damage too.

### ISSUE-28 — `defaultStorages: ['secure', …]` falls back to `localStorage` without a word when the native adapters are not registered

**Status:** RESOLVED · **Reported:** 2026-12-23 from a consumer's Android app · **Affects:** 4.0.1 (the latest), `defineStorage()` / `Strata.selectDefaultAdapter()`

**Symptom.** An app that asks for the encrypted store and never calls `registerCapacitorAdapters()` runs on
`localStorage`. Nothing throws, nothing is logged at any level, and every read and write works, so it looks right on a
device too. The app that reported this had asked for `['secure', 'preferences', 'localStorage', 'memory']` for months.

**Repro.**

```ts
import { defineStorage } from 'strata-storage';
const storage = defineStorage({ defaultStorages: ['secure', 'preferences', 'localStorage'] });
await storage.set('token', 'x');          // on a phone: written to the web view's localStorage
```

**Cause.** `defineStorage()` registers the web adapters only (`src/index.ts:107-131`), and `selectDefaultAdapter()`
(`src/core/Strata.ts:1786-1802`) takes the first name in the list that IS registered. A name nobody registered is
skipped in silence. The package's own guide says to register them (`AI-INTEGRATION-GUIDE.md:284`), but nothing at run time does.

**Suggested fix.** When a name in `defaultStorages` has no registered adapter, `logger.warn` once with the name, what is
used instead and the import that registers it. For `secure` go further: refuse to fall back to an unencrypted store
unless the config says so, because the caller asked for encryption. A test for each: the warning appears once, and
`secure` without its adapter does not end up in `localStorage`.

**Workaround in use.** The app registers both native adapters itself at start, after a real write, read and delete.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. `secure` throws when it would fall back; `allowInsecureFallback` opts in. Other unregistered names warn once.

### ISSUE-27 — A tab whose IndexedDB connection or Cache was closed elsewhere stays broken until it reloads

**Status:** RESOLVED · **Reported:** 2026-12-22 from LifeWell (product audit; the `verify:runtime` dev-server log) · **Affects:** 4.0.1 (the latest), web `IndexedDBAdapter` and `CacheAdapter`

**Symptom.** A LifeWell tab left open while another tab on the same origin cleared its site data logged this every minute, for as long as it stayed open: 100 times between 15:12 and 16:51 on 22 December, until the tab was closed:

```
[strata-storage] TTL cleanup error in indexedDB: InvalidStateError: Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.
    at IndexedDBAdapter.keys (strata-storage.js:3206:22)
    at async IndexedDBAdapter.cleanupExpired (strata-storage.js:2301:16)
[strata-storage] TTL cleanup error in cache: NotFoundError: Failed to execute 'keys' on 'Cache': Entry was not found.
```

It is not only the sweep. Every `get` and `set` in that tab fails the same way, because both adapters keep using the
handle they opened first.

**Cause.** `IndexedDBAdapter.openDatabase()` returns the cached `this.db` for the adapter's whole life
(`src/adapters/web/IndexedDBAdapter.ts:80`) and sets neither `onversionchange` nor `onclose`, so a connection the
browser has closed (site data cleared, `deleteDatabase` or a higher version opened in another tab, storage pressure)
is reused forever. `CacheAdapter` keeps `this.cache` the same way (`src/adapters/web/CacheAdapter.ts:72`); a Cache
deleted elsewhere answers `NotFoundError` to every call.

**Repro.** Tab A: any page using the `indexedDB` and `cache` adapters. Tab B, same origin: DevTools → Application →
Clear site data (or `indexedDB.deleteDatabase(name)` and `caches.delete(name)`). Wait a minute: tab A logs both errors,
and `storage.get(...)` / `storage.set(...)` in tab A reject until it reloads.

**Fix.** Set `db.onversionchange = () => { db.close(); this.db = undefined; }` and `db.onclose = () => { this.db =
undefined; }`; when `db.transaction` throws `InvalidStateError`, drop the handle and reopen once before failing. In the
Cache adapter, on `NotFoundError` drop `this.cache` and `caches.open` again once. A test that deletes the database
from a second connection while the adapter holds one, and expects the adapter's next `get` to succeed.

**Consumer impact.** Rare in LifeWell, which never deletes its own database: a person who clears site data with a
second tab open, and the automation gates, which reset state between accounts. Until that tab reloads, its
preferences, drafts and cached queries can be neither read nor saved. LifeWell records the dependency in its
`docs/PACKAGES.md` and moves to the fixed release when it ships.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. Closed handles are dropped and reopened once.

### ISSUE-25 — This queue says the next is ISSUE-16, but ISSUE-17 to ISSUE-22 exist and ISSUE-16 is in neither file

**Status:** RESOLVED · **Reported:** 2026-11-27 from the product PDF series · **Affects:** `docs/REPORTED-ISSUES.md`, `docs/RESOLVED-ISSUES.md`

**Symptom.** The "next issue" line said `ISSUE-16` while ISSUE-17 to ISSUE-22 were already filed, and no file holds an ISSUE-16. (Filing ISSUE-23 to ISSUE-26 moved the line to ISSUE-27.)

**Suggested fix.** Find what ISSUE-16 was (git log of both files) and restore it to the right file, or record that the number was skipped.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. ISSUE-16 was skipped: it appears in no commit as an entry, only as "the next issue" in 3.1.4 (`cfa1bb2`).

### ISSUE-23 — The README says query() matches tags; the source and docs say tags can't be queried

**Status:** RESOLVED · **Reported:** 2026-11-27 from the product PDF series · **Affects:** `README.md` (query section); `Strata.query`

**Symptom.** The README says `query()` matches tags. `Strata.query` decodes each value and matches only its fields, and the docs say tags cannot be queried. A developer following the README gets no results for a tag query.

**Suggested fix.** Correct the README (or add tag matching to `query()` and document it).

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. README and types corrected; queries match value fields, tags are for `clear({ tags })`.

### ISSUE-19 — importing the main entry builds a default singleton, so `defineStorage` alone carries every web adapter
- **Found:** 2026-11-22, in a private Capacitor 8 consumer app (3.1.4 and 3.1.7).
- **What:** `dist/index.js` creates `const storage = defineStorage({ defaultStorages: [`localStorage`, `indexedDB`, `sessionStorage`, `memory`] })` at module top level, so importing `defineStorage` also builds a `Strata` instance and registers every web adapter. A consumer that only calls `defineStorage` carries about 120 KB of library code it never uses, and `"sideEffects": false` in `package.json` tells bundlers the module is pure when it is not. The consumer loads the package lazily, off its first screen, to keep its first-load budget.
- **Fix:** move the default singleton out of the main entry (a `strata-storage/default` subpath, or a lazy `getDefaultStorage()`), so the main entry is side-effect free and `sideEffects: false` becomes true. **Priority:** high (first-load size for every web consumer).

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. The instance moved to `strata-storage/default`. Measured: a small export costs 0.3 kB gzipped (was 20.4 kB). `defineStorage()` itself still registers the web adapters by design.

### ISSUE-21 — EncryptedStorage uses the deprecated androidx.security EncryptedSharedPreferences
- **Found:** 2026-11-22, same consumer, Android build warnings.
- **What:** `android/src/main/java/com/strata/storage/EncryptedStorage.java:7` and `:37` build on `androidx.security.crypto.EncryptedSharedPreferences`, which androidx has deprecated; every consumer build warns.
- **Fix:** move the encrypted adapter to a supported store (Tink-backed keys with DataStore, or the Keystore directly), keeping the stored data readable across the upgrade. **Priority:** medium.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. Same change as ISSUE-11.

### ISSUE-11 — Android `EncryptedStorage.java` compiles against a deprecated Jetpack API

- **Symptom:** every consumer's Gradle build prints `Note: …/node_modules/strata-storage/android/src/main/java/com/strata/storage/EncryptedStorage.java uses or overrides a deprecated API. Recompile with -Xlint:deprecation for details.`
- **Where:** `android/src/main/java/com/strata/storage/EncryptedStorage.java:7-42`. It uses
  `androidx.security.crypto.EncryptedSharedPreferences` and `MasterKey`
  (`androidx.security:security-crypto:1.1.0`, `android/build.gradle:58`). Jetpack deprecated both;
  the library has no successor API.
- **Affected:** `strata-storage@3.0.0`, the current release. Reproduced 2026-09-23 with
  `yarn android:build:debug` in ClearHire (`clearhire-project-root/clearhire`, Capacitor 8.5.2, AGP from
  the Capacitor 8 template). The build succeeds; this is a deprecation note, not a failure.
- **Expected fix:** move the encrypted adapter to a supported primitive. The usual path is Android
  Keystore (AES-GCM key) plus a plain `SharedPreferences` or DataStore holding the ciphertext. It needs a
  migrate-on-read from the old `EncryptedSharedPreferences` file, so existing encrypted values survive. Keep
  the API 23+ refusal.
- **Workaround:** none needed yet; the deprecated API still works.
- **Rechecked 2026-11-04:** `security-crypto` 1.1.0 is still the newest release (Google Maven metadata, last
  updated 2025-07-30), so there is no in-library upgrade that clears the note, and an
  `@SuppressWarnings("deprecation")` would only hide it. The fix is a format migration, so it ships as its own
  minor release: (1) a new `KeystoreCipher` holding an AES-256-GCM key in `AndroidKeyStore` under a new alias,
  writing `base64(iv || ciphertext)` into a plain `SharedPreferences` file named `<name>.v2`; (2) on first open,
  if the legacy `EncryptedSharedPreferences` file exists, read every entry through it, write each into the v2
  store, verify the count, then delete the legacy file. A failed migration leaves the legacy file in place and
  serves reads from it; (3) keep `security-crypto` as a dependency only for that read-once path, and drop it a
  major later; (4) keep the API 23 refusal. Prove the change on a debug build that starts with legacy data and
  keeps its values after the upgrade.
- **Found while working on:** the 2026-09-23 fleet package baseline rollout
  (`~/Documents/ahsan-work/code/docs/tracking/package-baseline-rollout-2026-09-23-tracker.json`). Priority:
  low, but it must be done before security-crypto is removed.

**Resolved:** 2026-12-24 · **Fixed in:** `5.0.0`. `KeystoreCipher.java` and a migrate-on-read from the old file. Proved on an Android 17 (API 37) emulator with R8 on: values written by 4.0.1, upgraded in place, read back, restarted and read again; then a damaged entry, a mismatched key and recovery with `clear()`.

### ISSUE-20 — the Android keep rules never reach consuming apps
- **Found:** 2026-11-22, in a consumer release-health pass.
- **What:** `android/build.gradle` listed `proguard-rules.pro` under `proguardFiles`, which applies only to the library's own minified build. Without `consumerProguardFiles`, an app that enables R8 can strip classes Strata reaches by reflection.
- **Fix:** `consumerProguardFiles 'proguard-rules.pro'` now exports the plugin's narrow rules and exact missing-annotation exclusions. **Resolved:** 2026-12-01 · **Fixed in:** `4.0.0`. A Capacitor 9 demo consumer's R8 release bundle built successfully.

### ISSUE-22 — the Android module still uses Groovy DSL syntax Gradle is retiring
- **Found:** 2026-11-22, in a consumer Gradle warning pass.
- **What:** property assignments without `=` in `android/build.gradle` emitted Gradle deprecation warnings.
- **Fix:** the plugin's assignments now use the supported property syntax. **Resolved:** 2026-12-01 · **Fixed in:** `4.0.0`. The Capacitor 9 demo consumer's release bundle built successfully; one remaining warning originates in the generated app template.

---

### ISSUE-15 — Firebase backend names absent from public StorageType

**Status:** ✅ RESOLVED · **Reported and resolved:** 2026-10-31 · **Affects:** `3.1.3` and earlier · **Fixed in:** `3.1.4` · **Reporter:** Strata Storage docs finalization fact review.

**Symptom:** `enableFirebaseSync(storage, config)` registers the optional `firestore` and `realtime` adapters, but consumer TypeScript rejects `storage.set('key', value, { storage: 'firestore' })` and the equivalent Realtime call. The public `StorageType` union omits both names.

**Repro:** Configure the Firebase integration, then compile a consumer snippet selecting either backend through `StorageOptions.storage`. The adapter name is accepted at runtime but fails the public type check.

**Root cause:** `src/firebase.ts` bypassed the narrow `StorageType` union with casts when emitting Firebase change records, while `src/types/index.ts` did not include the optional adapter names.

**Fix:** Add both names to `StorageType` and remove the casts on Firebase change records. No adapter behavior changed. Verify the generated declaration, consumer typecheck, package gates and published tarball before closing the issue.

---

### ISSUE-14 — Same-key raw import deletes the migrated preference

**Status:** ✅ RESOLVED · **Reported:** 2026-10-08 · **Resolved:** 2026-10-21 · **Affects:** `3.1.0` · **Fixed in:** `3.1.1` · **Reporter:** integration compatibility test.

**Symptom:** `importRawSync` returns the adopted string, but the following `getSync` returns `null`. Existing preferences disappear when an application preserves its physical keys with `keyPrefix: false`.

**Repro:** In a browser with the published 3.1.0 package:

```js
localStorage.setItem('demo:theme', 'dark'); // pre-library data fixture
const storage = defineStorage({ keyPrefix: false, namespace: 'demo' });
storage.importRawSync('demo:theme', 'theme', { storage: 'localStorage' }); // 'dark'
storage.getSync('theme', { storage: 'localStorage' }); // null, expected 'dark'
```

**Root cause:** `src/adapters/web/LocalStorageAdapter.ts:176`, `importRawSync` calls `this.setSync(key, value)` then unconditionally `storage.removeItem(rawKey)`. When `rawKey` equals the fully prefixed destination, removal deletes the newly written envelope. The published `dist/core/Strata.js` documentation includes a same-key example.

**Suggested fix:** Remove the source only when its physical key differs from the destination. Verify namespace/keyPrefix combinations, existing-envelope precedence, localStorage and sessionStorage, and write failures.

**Consumer mitigation:** Import to a separate persistent journal through supported APIs, validate, write/read-back the destination, then remove the journal. Resume the journal after a failed final write. Re-check on the next package upgrade; remove the workaround after same-key preservation and interrupted-migration checks pass. No raw storage access is needed in consumer code.


**Fix:** Compare the exact source physical key with the fully resolved destination key after a successful envelope write. Skip removal only when they are identical; distinct-source migration semantics are unchanged. Verified through the built public API for localStorage/sessionStorage, existing-destination precedence, and write failure preservation.


> **2026-09-01 — the entire open queue closed in `2.9.0`.** Six entries from five consumer projects
> (LabFlow, ClearHire, HabitForge, LifeWell, Trizlink). Four of them were one root cause seen from four
> angles: web adapters share a storage area with every other script on the origin, and the default empty
> key prefix made a name test match everything there. Fixed by identifying our own data by **shape** — a
> stored value counts as ours only if it is a `StorageValue` envelope. Every fix below was verified by
> driving the reporter's own repro in a real browser against published `2.8.5` first, then against the
> release. `docs/REPORTED-ISSUES.md` is now empty.

### ISSUE-13 — `sessionStorage` keys were never prefixed, contradicting the 3.0.0 release notes

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-09-24 · **Affected:** `3.0.0`, `3.0.1` ·
**Fixed in:** `3.1.0` · **Reporter:** ZTools (strata adoption, run-to-verify in a real browser)

- **Symptom:** a `defineStorage({ namespace: 'ztools' })` instance writing `{ storage: 'sessionStorage' }` produced
  the physical key `ztools:<key>`, while localStorage produced `strata:ztools:<key>`.
- **Where:** `src/adapters/web/SessionStorageAdapter.ts` — `constructor(prefix = '')` overrode
  `LocalStorageAdapter`'s `DEFAULT_WEB_KEY_PREFIX` default. `adapterConfigFor` only fills a prefix when
  `keyPrefix` is set explicitly, so the default path never reached it.
- **Fix:** default to `DEFAULT_WEB_KEY_PREFIX`. Existing bare envelope keys are adopted by the 3.0.0 per-key
  migration on read.

### ISSUE-12 — Android build fails configuring `:strata-storage`: `proguard-android.txt` is no longer supported

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-09-24 · **Affected:** `3.0.0` and earlier ·
**Fixed in:** `3.0.1` · **Reporter:** ZTools (`ztools-root/ztools`, Capacitor 8.5.2, Gradle 9.4.1)

- **Symptom:** `./gradlew assembleDebug` in the consumer fails before compiling anything:
  `A problem occurred evaluating project ':strata-storage'. > getDefaultProguardFile('proguard-android.txt')
  is no longer supported since it includes -dontoptimize … Instead use
  getDefaultProguardFile('proguard-android-optimize.txt)`.
- **Where:** `android/build.gradle:37` (release buildType). `minifyEnabled false` does not help — the call is
  evaluated at configuration time. ClearHire built on 3.0.0 on 2026-09-23 with an older AGP, so the
  failure appears as soon as a consumer's AGP moves forward.
- **Fix:** use `proguard-android-optimize.txt`, the file every official Capacitor plugin and native-update
  (its own ISSUE-01) already use.
- **Found while working on:** the ZTools package-upgrade + strata-storage adoption pass, 2026-09-24.

### ISSUE-01 — Empty-prefix adapters claim the entire `localStorage` namespace, then error-log on other apps' keys


**Status:** 🔴 OPEN · **Reported:** 2026-07-15 from LabFlow (private repo `aoneahsan/lab-system`) ·
**Affects:** `strata-storage` **≤ 2.8.5 — fixed in 2.9.0** (first seen on 2.8.1), `src/adapters/web/LocalStorageAdapter.ts` (and
`SessionStorageAdapter.ts`, same shape)

#### Symptom (as seen in LabFlow)

Console noise on every TTL cleanup tick / `keys()` call, of the form:

```
Failed to get key logger-level from localStorage: SyntaxError: Unexpected token 'w', "warn" is not valid JSON
```

It is non-fatal — `getSync()` catches per key and the sweep continues — but it pollutes the console of a
production app with errors that look like application faults, and it does so for a key **strata-storage
does not own**.

#### Root cause (verified against this repo's source, not inferred)

1. `LocalStorageAdapter.prefix` defaults to `''` (`constructor(prefix = '')`, line ~40).
2. `keysSync()` (line ~250) enumerates **all** of `localStorage` and keeps every key where
   `fullKey?.startsWith(this.prefix)`. **With an empty prefix, `startsWith('')` is `true` for every key**,
   so the adapter treats every key written by *any* other code on that origin as its own.
3. For each such key it calls `getSync(key)` (line ~97), which does `deserialize(item)` and therefore
   `JSON.parse`s the raw value.
4. Any foreign key holding a **non-JSON raw string** throws, and the `catch` logs at **error** level
   (`logger.error(\`Failed to get key ${key} from ${this.name}:\`, error)`).
5. `BaseAdapter.cleanupExpired()` (`src/core/BaseAdapter.ts` line ~69) is a per-key sweep built on
   `keys()` + `get()`, so the automatic TTL tick walks the whole foreign namespace and reproduces this on
   a timer.

In LabFlow the trigger is its centralized logger's own `localStorage` key (`logger-level`), whose value is
an intentional raw string (`warn`, not `"warn"`). That key is written and read by LabFlow's logger and is
none of strata-storage's business — the package should not be parsing it at all.

#### Repro

```js
localStorage.setItem('logger-level', 'warn');          // any foreign, non-JSON raw string
const s = new Strata();                                 // default config → empty prefix
await s.initialize();
await s.cleanupExpired();                               // → logger.error for the foreign key
```

#### Suggested fix (package-side — pick one; 1 is the real fix)

1. **Namespace-scope the sweep (preferred).** Don't let an empty prefix mean "everything". Either default the
   web adapters to a real namespace (e.g. `strata:`), or track adapter-owned keys explicitly so `keysSync()`
   can never return a key this adapter didn't write. This also fixes the more serious latent problem below.
2. **Tolerate non-JSON.** A `deserialize()` failure means "not one of ours / not readable" — treat it as a
   skip (return `null`) and log at **debug**, not `error`. Cheap, and correct regardless of prefix.
3. Ideally both: (1) for correctness, (2) for defensiveness.

#### Why this matters beyond the log noise (please read before triaging as cosmetic)

With an empty prefix the adapter doesn't just *read* foreign keys — `keysSync()` reports them as strata keys,
so anything built on `keys()` operates on data the package doesn't own. `cleanupExpired()` calls
`remove(key)` for any key whose parsed value happens to carry an `expires` field in the past, and
`clear()`'s "clear all with our prefix" branch (line ~196) would match every key on the origin. A foreign
key that *is* valid JSON with an `expires` property could therefore be **deleted from another app's
storage**. The LabFlow case is benign only because its value fails to parse.

#### Downstream status (LabFlow)

Not worked around in LabFlow — its logger's raw-string value is intentional and its "no `console.*`, one
centralized logger" rule is IRON-SOLID, so the correct fix is here. LabFlow records this in
`docs/PROJECT-RECORD.md` §9 as a known, non-fatal, third-party console-noise item pending this package.

#### Interim mitigation — now documented publicly (2026-07-25)

Still OPEN. Pending a fix, the package README states the defect plainly under **Limitations** and gives
consumers the workaround that exists today, since `initializeAdapters()` forwards adapter config through
to `adapter.initialize()`:

```typescript
defineStorage({ adapters: { localStorage: { prefix: 'myapp:' } } });
```

#### ⚠️ The real fix needs an owner decision — it is data-migrating, not just a code change

Suggested fix 1 ("default the web adapters to a real namespace, e.g. `strata:`") **changes where every
existing consumer's data lives.** Every key written by every prior version was stored unprefixed; a new
default prefix makes all of it unreadable on upgrade, with no error — reads simply return `null`. That is
a breaking change requiring a major version and a migration path (read-through to the unprefixed key,
rewrite under the prefix), not a patch.

Suggested fix 2 (treat a `deserialize()` failure as "not ours" — return `null`, log at `debug` instead of
`error`) is safe, non-breaking, and fixes the reported console-noise symptom on its own. It does **not**
fix the underlying namespace-claiming problem, which is the part with data-loss potential.

Owner decision needed on which path to take, and whether fix 2 ships first as a patch.

#### Second consumer, independently — ClearHire, 2026-08-22, on `2.8.5`

Reported from ClearHire (private repo `aoneahsan/clearhire`, branch `redevelop-v1`), found by USING the app
in a browser rather than by any gate. Same root cause, four minor versions later, so recording it here rather
than opening a duplicate.

```
[strata-storage] Failed to get key _cltk from sessionStorage: SyntaxError:
Unexpected non-whitespace character after JSON at position 1
```

Chain: `TTLManager.cleanup` → `Strata.cleanupAllAdapters` → `SessionStorageAdapter.keys` → `keysSync` →
`getSync` → `deserialize`. It fires **twice on every page load** — once from `cleanupExpired` and once from
`cleanupAllAdapters`.

**🔴 What is new here, and it is not the adapter.** LabFlow's trigger was `logger-level`, a key **LabFlow
itself writes**. ClearHire's is `_cltk` (measured value `1psy75t`), written by **Microsoft Clarity** — a
third-party SDK. The consumer does not control that key, cannot change its format, and cannot stop it being
written without removing analytics the product is required to carry. So the "it is the other app's unusual
value" reading of ISSUE-01 does not survive a second data point: **any origin running any third-party script
that uses raw-string storage reproduces this**, which is most origins.

**🔴 AND THE DOCUMENTED MITIGATION DOES NOT WORK — this is the part worth triaging on.** The interim
mitigation above tells consumers to pass `defineStorage({ adapters: { localStorage: { prefix: 'myapp:' } } })`.
**ISSUE-08 in this same file reports that this config never reaches the adapter and is a silent no-op.**
Read together: a consumer whose trigger is a third-party key has *no* available remedy — they cannot change
the foreign value (it is not theirs) and the prefix workaround does not take effect. That combination is
what makes suggested fix 2 (treat a `deserialize()` failure as "not ours" — return `null`, log at `debug`)
worth shipping as a patch on its own, ahead of the data-migrating fix 1.

**Downstream status (ClearHire):** not worked around. `console.*` is banned there and the noise comes from
this package's own logger, so the fix belongs here. Recorded in that project's wave-3 tracker as `D-W3-05`.

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

**Approach: ownership by SHAPE, not by name.** An adapter now treats a key as its own only when the
stored value deserializes into a `StorageValue` envelope (`isStorageEnvelope`, exported). With an empty
prefix a name test cannot distinguish our data from another script's; shape can. `keys()`, the TTL sweep
and `clear()` are all bounded by it, and a value we cannot read is skipped at `debug` — a foreign value
is not an error, it is evidence the key belongs to somebody else.

🔴 **The owner decision this entry asked for is answered, and neither of the two options offered was
taken.** Suggested fix 1 (default the adapters to a `strata:` namespace) is data-migrating and was
deferred to **3.0.0** — see root `PENDING-TASKS.md` `TASK-001`; it will be built *on* this release,
because deciding whether a bare key is ours during a migrate-on-read is exactly what the shape check
answers. Suggested fix 2 (tolerate non-JSON) fixes only the log noise. The shape check delivers the
isolation of 1 with the compatibility of 2: no key moves, nothing needs migrating.

🔴 **Correction to this entry's own severity assessment.** ISSUE-08's related finding 2 recorded the
data-loss path as "latent, not live on 2.8.5". Driving the repro in a real browser against published
2.8.5 showed it **firing**: a planted foreign key `someOtherApp:session` holding valid JSON with a past
`expires` was **deleted**, and an unfiltered `clear()` removed **3 of 3** planted foreign keys. The
earlier reading came from a configuration where `Strata.cleanupExpired()` returns early because the TTL
manager does not exist before `initialize()`.

**Verified in Chrome (Chrome for Testing), published 2.8.5 → local 2.9.0:**

| Check | 2.8.5 | 2.9.0 |
|---|---|---|
| LabFlow repro — `logger-level` = `warn` produces an error log | ✗ 4 errors | ✓ 0 |
| ClearHire/Trizlink repro — `_cltk` in `sessionStorage` produces an error log | ✗ 3 errors | ✓ 0 |
| `keys()` returns foreign keys | ✗ leaked `foreignJson` | ✓ none |
| Foreign key with a past `expires` survives the sweep | ✗ deleted | ✓ intact |
| `clear()` leaves foreign keys alone | ✗ 0/3 survived | ✓ 3/3 survived, ours still cleared |

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: shape-based ownership
- [x] Confirmed against the LabFlow repro (no error log; `keys()` returns only our own keys)
- [x] Confirmed against the ClearHire case (`_cltk` present, page load produces no `strata-storage` error)

---

### ISSUE-06 — Version claims in the repo's own docs contradict `package.json` and each other


**Status:** RESOLVED · **Reported:** 2026-07-29 while refreshing the global `aoneahsan-cccs-strata-storage`
skill · **Affects:** documentation only — no runtime impact · **Severity:** low

#### Symptom

Three in-repo statements about the current version disagree, so an agent or contributor reading any one of
them alone reaches a false conclusion about what is released:

| Source | Claim |
|---|---|
| `package.json:3` | version is **`2.8.5`** |
| `CHANGELOG.md:8,16` | `[2.8.5] - 2026-07-25` and `[2.8.4] - 2026-07-25` both released |
| `CLAUDE.md:11-13` | npm `latest` is **`2.8.2`, a bad release**; "the repo is at **2.8.3** … **awaiting `npm publish` by the owner**" |
| `docs/MANUAL-TASKS.md:17-18,43` | `2.8.3` "was published 2026-07-25 and is now `latest`"; the publish row is ticked **done** 2026-07-25 |

`CLAUDE.md` is contradicted by `MANUAL-TASKS.md` on whether 2.8.3 shipped, and by `package.json` +
`CHANGELOG.md` on the current version — it is two releases stale and still describes a publish that its own
sibling file records as completed.

Separately, **ISSUE-01 above carries `Affects: strata-storage@2.8.1`** while remaining open through 2.8.5.
A reader on 2.8.5 can reasonably read that header as "already fixed", which is the opposite of the truth,
and consumer skills copied the ≤2.8.1 framing.

#### Why it matters

`CLAUDE.md` is the first file an agent reads in this repo, and it is the one asserting a bad `latest` and a
pending publish. Acting on it produces a wrong deprecation call, a duplicate publish attempt, or a version
bump from the wrong base.

#### Suggested fix (docs only)

1. Refresh `CLAUDE.md:8-13` to the real state: current version, the actual open-issue count, and the 2.8.2
   deprecation status as recorded in `docs/MANUAL-TASKS.md` — or replace the version prose with a pointer to
   `MANUAL-TASKS.md`/`CHANGELOG.md` so there is one home for it rather than three.
2. Change ISSUE-01's header to `Affects: ≤ 2.8.5 (still open)`, or add "still reproduces on `<version>`" and
   keep it current as versions ship — an `Affects:` pinned to first-sighting reads as a fixed range.
3. Consider making the version line in `CLAUDE.md` a pointer rather than a value; a hand-copied version
   number in a fourth place will drift again.

**Last updated:** 2026-07-29 (ISSUE-06 added — version-claim drift across `CLAUDE.md`, `MANUAL-TASKS.md` and
`package.json`, plus ISSUE-01's stale `Affects:` range. Earlier, 2026-07-25: interim mitigation documented in
the README; owner decision noted on the ISSUE-01 fix path. Resolved entries from that pass — ISSUE-02 …
ISSUE-05 — are in `docs/RESOLVED-ISSUES.md`.)

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

`CLAUDE.md` and `AGENTS.md` no longer carry a version value at all — the prose that claimed npm `latest`
was `2.8.2` with `2.8.3` "awaiting publish" is replaced by a pointer to `CHANGELOG.md` and
`docs/MANUAL-TASKS.md`, so there is one home for the fact instead of four. ISSUE-01's stale
`Affects: 2.8.1` framing is moot now that it is closed.

🔴 **Corrected with a gate, not just an edit.** `yarn build` now fails when the README's at-a-glance
`| **Version** | \`x.y.z\` |` row disagrees with `package.json`, and when the row is missing entirely.
That row is what npmjs.com renders, it is hand-maintained, and it had already shipped stale once (2.8.5).
The gate was watched failing against both shapes — a wrong version and a deleted row — before being
trusted.

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: single source + a build gate
- [x] `CLAUDE.md`, `MANUAL-TASKS.md`, `CHANGELOG.md` and `package.json` agree
- [x] ISSUE-01's affected range is current — its `Affects:` line now reads `≤ 2.8.5 — fixed in 2.9.0`
      rather than the first-sighting pin `2.8.1`, which is the second half of what this entry reported
      and was still outstanding when the entry was first marked resolved

---

### ISSUE-07 — An unscoped `subscribe()` throws, because it attaches to adapters that cannot subscribe


**Reported by:** LifeWell click dummy (`lifewell-project-root/click-dummy/db.js`) · 2026-07-29
**Affected version:** 2.8.5 (current) · **Severity:** high — it kills application boot
**Symptom (verbatim):**

```
NotSupportedError: Operation 'subscribe' is not supported by indexedDB adapter
    at J.subscribe (strata.iife.js:1:49502)
    at i (strata.iife.js:1:36939)
    at c.subscribe (strata.iife.js:1:36979)
```

**Repro.** Create an instance that registers the default web adapters, then subscribe with no options —
the shape the docs describe as "omit options to hear every adapter":

```js
const storage = defineStorage({ adapters: { localStorage: { prefix: 'app:' } } });
storage.subscribe(change => render(change));   // throws
```

**Root cause.** `Strata.subscribe` fans the subscription out across every registered adapter and does not
skip the ones whose `subscribe` is unimplemented. `IndexedDBAdapter.subscribe` throws `NotSupportedError`
rather than returning a no-op unsubscribe, so the first unsupported adapter aborts the whole call. Because
the default registration includes `indexedDB`, the documented "hear everything" form is unusable on any
instance built with the defaults.

**Consequence.** The throw propagates out of whatever set up the subscription — in our case the store's
boot promise — so the app does not start. There is no partial-success path: the caller cannot tell which
adapters did attach.

**Suggested fix (in preference order).**
1. `subscribe()` skips adapters that do not implement it, and returns an unsubscribe closing over the ones
   that did. An observer that hears fewer backends is the expected outcome of "hear every adapter" when
   some cannot speak.
2. Failing that, have `IndexedDBAdapter.subscribe` return a no-op unsubscribe instead of throwing —
   `NotSupportedError` is right for a direct call and wrong for a fan-out.
3. At minimum, document that the options-less form is unsafe whenever `indexedDB` or `cache` is
   registered, which is every default instance.

**Consumer workaround (in use).** Scope every subscription to a backend that supports it:

```js
storage.subscribe(cb, { storage: 'localStorage' });
```

**Note.** Cross-tab change delivery for `localStorage` needs no `sync` feature — the adapter attaches a
`storage`-event listener itself — so the scoped form loses nothing for the common case.

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

**Suggested fix 1 was taken.** `Strata.subscribe` skips adapters whose `capabilities.observable` is
false and returns an unsubscribe closing over the ones that did attach — an observer that hears fewer
backends is the expected outcome of "hear every adapter" when some cannot speak. A `subscribe()` that
throws from inside a custom adapter is caught and skipped too, so one misbehaving adapter cannot cost the
caller every other subscription. Naming a non-observable backend **explicitly** now logs a warning that
says the subscription will never fire, rather than failing silently — the caller asked for something
specific.

**Verified in Chrome, LifeWell's exact two lines**, on a default instance registering `indexedDB`:

| Check | 2.8.5 | 2.9.0 |
|---|---|---|
| `storage.subscribe(cb)` with no options | ✗ `NotSupportedError: Operation 'subscribe' is not supported by indexedDB adapter` | ✓ no throw |
| callback still receives a `localStorage` change | ✗ never fired | ✓ fired |

The consumer workaround (`{ storage: 'localStorage' }`) remains valid and is still the tighter thing to
write when only one backend matters.

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: skip non-observable adapters in the fan-out

---

### ISSUE-08 — `defineStorage({ adapters: { localStorage: { prefix } } })` never reaches the adapter, so the documented ISSUE-01 mitigation is a silent no-op


**Status:** 🔴 OPEN · **Reported:** 2026-07-30 from the HabitForge click dummy
(`habitforge-project-root/click-dummy`) · **Affects:** `strata-storage@2.8.5`

#### Symptom

The per-adapter `prefix` is the mitigation ISSUE-01 tells consumers to apply, and the fleet skill
(`aoneahsan-cccs-strata-storage`) has been instructing every project to write it. It does nothing: values
are stored at the bare logical key and `adapter.prefix` stays `""`.

#### Repro (measured, not inferred)

Reading the physical key straight back out of a `localStorage` stand-in:

```js
const s = defineStorage({
  adapters: { localStorage: { prefix: 'hf-dummy:' } },
  defaultStorages: ['localStorage'],
});
s.setSync('axis:theme', 'dark');
// physical keys -> ["axis:theme"]        expected ["hf-dummy:axis:theme"]
// s.getRegistry().get('localStorage').prefix -> ""   expected "hf-dummy:"
```

The adapter itself is correct — it is only `defineStorage` that drops the option:

```js
const a = new LocalStorageAdapter();
console.log(a.prefix);                       // ""
await a.initialize({ prefix: 'hf-dummy:' });
console.log(a.prefix);                       // "hf-dummy:"   ← honoured
a.setSync('k', 'v');
// physical keys -> ["hf-dummy:k"]           ← correct
```

So `initialize({ prefix })` works and the config path to it does not.

| What the consumer writes | Physical key | `adapter.prefix` |
|---|---|---|
| `defineStorage({ prefix: 'x:' })` | `theme` | `""` — already documented as a no-op |
| `defineStorage({ adapters: { localStorage: { prefix: 'x:' } } })` | `theme` | **`""` — this issue** |
| `new LocalStorageAdapter()` + `initialize({ prefix: 'x:' })` | `x:theme` | `"x:"` |
| `defineStorage({ namespace: 'x' })` | `x:theme` | `""` |

#### Why it matters more than it looks

ISSUE-01's guidance is the only isolation advice consumers are given, and it is reachable only through
`defineStorage` — so **every project that followed it is still running the empty default** and believes
otherwise. That is worse than no guidance, because it removes the prompt to check.

It bites hardest on `file://`, where **every document shares a single origin**: an unprefixed dummy or
local tool writing keys named `habits`, `settings` or `theme` collides with every other local page the
user has ever opened.

#### Suggested fix

Pass the per-adapter config through to `adapter.initialize()` in `defineStorage`'s adapter setup — the
adapter already accepts and honours it, so this looks like a plumbing gap rather than a design decision.
If the intent is that `namespace` supersedes `prefix`, then say so in ISSUE-01 and in the docs, and
consider deprecating the per-adapter `prefix` so it cannot be written silently.

#### Two related findings from the same session, both worth folding into the docs

1. **`defaultStorages` does not protect the sync path.** It reads as an ordered fallback list. With
   `localStorage` unavailable, `defineStorage({ defaultStorages: ['localStorage','memory'] }).setSync(...)`
   still selected `localStorage` and threw `SerializationError: Failed to store key k in localStorage`
   rather than falling through to `memory`. Consumers must probe availability themselves.
2. **The ISSUE-01 sweep is latent, not live, on 2.8.5 — good news worth recording.** After
   `defineStorage(...)`, `adapter.ttlCleanupInterval` was **not set** (no timer started), and an explicit
   `cleanupExpired()` did **not** delete planted foreign keys carrying a past `expires`
   (`someOtherApp:session`, `plainForeignKey` both survived). ISSUE-01's data-loss path therefore did not
   reproduce in this configuration. Worth confirming against a real browser before softening ISSUE-01's
   severity.

**Consumer workaround (in use).** `defineStorage({ namespace: 'hf-dummy' })` — it does prefix the physical
key (`hf-dummy:axis:theme`), and a second instance without the namespace reads `null` for the same logical
key, so the partition is real.

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

**The reporter's diagnosis was right and the cause was one level further down.** `initializeAdapters()`
did forward the per-adapter config — but the **synchronous API is deliberately usable before
`initialize()` resolves** (`selectAdapterSync` falls back to the registry), so an adapter reached that
way had never been configured and its `prefix` was still `""`. The repro is synchronous (`s.setSync(...)`
with no `await`), which is exactly that window. That is also why
`getRegistry().get('localStorage').prefix` read `""`.

Adapters now apply configuration **synchronously at registration** via a new `configure()` step, so the
prefix is live before any operation, sync or async. `initialize(config)` still works unchanged and calls
the same code. The late-registration path in `selectAdapter()`, which called `initialize()` with no
config at all, now passes it.

**Both related findings are fixed too, not just noted:**

1. **`defaultStorages` now protects the sync path.** It reads as an ordered fallback list and behaved as
   one only for the async API. `selectAdapterSync` walks the list and picks the first backend that is
   *synchronously usable*, via a new optional `isAvailableSync()`. Verified: with `localStorage` writes
   blocked, `defineStorage({ defaultStorages: ['localStorage','memory'] }).setSync('k','v')` threw
   `QuotaExceededError` on 2.8.5 and lands in `memory` on 2.9.0.
2. **The sweep was NOT latent — see the correction under ISSUE-01.** Measured live in a browser against
   published 2.8.5, a planted foreign key carrying a past `expires` was deleted and `clear()` removed all
   three planted foreign keys. The "did not reproduce" reading came from `Strata.cleanupExpired()`
   returning early before `initialize()` creates the TTL manager.

**Verified in Chrome, HabitForge's exact repro:**

| | 2.8.5 | 2.9.0 |
|---|---|---|
| physical keys after `setSync('axis:theme','dark')` | `["axis:theme"]` | `["hf-dummy:axis:theme"]` |
| `getRegistry().get('localStorage').prefix` | `""` | `"hf-dummy:"` |

The `namespace` workaround remains valid and unchanged. 🔴 Note the isolation reasoning has moved on:
after 2.9.0 neither a prefix nor a namespace is what keeps this library off other applications' keys —
shape-based ownership is. A prefix is now for a clean keyspace, not for safety.

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: synchronous `configure()` at registration

---

### ISSUE-09 — `defineStorage()` registers ALL six web adapters regardless of `defaultStorages`, so the expiry sweep reaches `sessionStorage` keys the instance was never meant to touch


**Status:** 🔴 OPEN · **Reported:** 2026-08-25 from LabFlow (private repo `aoneahsan/lab-system`,
Phase B wave 1 of the rebuild) · **Affects:** `strata-storage@2.8.5`, `defineStorage()` /
`registerWebAdapters()`, `src/core/BaseAdapter.ts` `cleanupExpired()`

#### Symptom

Every page load logged, at **error** level:

```
[strata-storage] Failed to get key _cltk from sessionStorage: SyntaxError: Unexpected token 's', "ts3hsf" is not valid JSON
```

`_cltk` is **Microsoft Clarity's** session key. It is written to `sessionStorage` by the Clarity tag, is
not JSON, and has nothing to do with this package.

#### Why this is NOT a duplicate of ISSUE-01 or ISSUE-08

ISSUE-01 is the empty-prefix `localStorage` case and ISSUE-08 is the per-adapter `prefix` option not
reaching the adapter. This is a third, separate fact, and it is the one that makes the other two
unavoidable rather than merely awkward:

🔴 **`defaultStorages` selects which adapters are READ, not which are REGISTERED.** `defineStorage()` is
`registerWebAdapters(new Strata(config))`, which registers all six web adapters unconditionally. The
expiry sweep in `BaseAdapter.cleanupExpired()` then enumerates every key in **every registered adapter**
and deserialises it — so an instance that only ever reads `localStorage` still walks `sessionStorage`,
`indexedDB`, cookies and the Cache API on a timer.

🔴 **Measured, not inferred:** setting `defaultStorages: ['localStorage']` was tried **first** and did
**not** fix it — re-driving the app produced the identical line. Only constructing `Strata` directly and
registering `MemoryAdapter` + `LocalStorageAdapter` by hand stopped it.

🔴 **The instance was namespaced and it made no difference.** It was constructed with
`namespace: 'labflow'` and still read, parsed and error-logged about `_cltk`. A namespaced storage
library should never read, parse, or log about a key outside its own namespace — that is the defect,
independently of which adapter the key lives in.

#### Repro

Any page that loads both strata-storage and Microsoft Clarity. Without Clarity:

```js
sessionStorage.setItem('_cltk', 'ts3hsf');   // any foreign, non-JSON raw string
const s = defineStorage({ namespace: 'anything', defaultStorages: ['localStorage'] });
await s.initialize();
await s.cleanupExpired();                     // → logger.error for a sessionStorage key
```

#### Suggested fix

Register only the adapters the instance will use, and make the sweep namespace-aware: enumerate keys
carrying the instance's own prefix and skip everything else rather than deserialising it to find out. A
foreign key that fails to parse should never reach `logger.error` — the package learning it cannot parse
somebody else's value is not an application error.

#### Worked around in the reporting project

`labflow/src/lib/storage/index.ts` constructs `Strata` directly and registers only `MemoryAdapter` and
`LocalStorageAdapter`. The workaround is in place, so nothing is blocked here — this is filed so the
package can fix the cause.

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

**Both halves of this report are addressed, and the second one is the real fix.**

1. **Registration is now controllable.** `adapters: { <name>: false }` opts an adapter out of
   *registration*, not merely initialization — `defineStorage` passes its config to
   `registerWebAdapters`, so an instance that only uses `localStorage` can register only what it needs.
2. **The sweep is harmless regardless.** 🔴 This is the part that matters, because the reporter's core
   objection — *"a namespaced storage library should never read, parse, or log about a key outside its own
   namespace"* — is now true **by construction, in every adapter, whatever is registered**. Ownership is
   decided by envelope shape, so a foreign key is never parsed-to-find-out, never returned by `keys()`,
   never deleted by the sweep, and never reaches `logger.error`.

🔴 **`defaultStorages` was behaving as documented, and the documentation was too thin.** It is the
preference order for choosing the *default* adapter; multi-adapter operations deliberately span
everything registered. That sentence existed nowhere, which is what made the behaviour read as a bug.
It is now stated in the README config table, in the code, and on the docs site.

**Verified in Chrome:** with `_cltk` = `ts3hsf` in `sessionStorage` and an instance configured
`{ defaultStorages: ['localStorage'] }`, a full sweep across every registered adapter produced **7
`logger.error` lines on 2.8.5 and 0 on 2.9.0**. Raising the level with the newly-exported
`setLogLevel('debug')` shows the skip instead:
`sessionStorage: skipping key "_cltk" — value is not readable as sessionStorage data (not written by this adapter).`

The LabFlow workaround (constructing `Strata` directly and registering two adapters by hand) can be
removed; `defineStorage` is safe again.

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: shape-based ownership + registration opt-out

---

### ISSUE-10 — With no namespace, TTL cleanup reads every other script's sessionStorage keys and logs an error for each


**Reported by:** Trizlink (`trizlink/src/services/storage.ts`, live at trizlink.com) · 2026-09-01
**Affected version:** 2.8.5 (current) · **Severity:** medium — no crash; a permanent error stream
**Symptom (verbatim, from the browser console on every page):**

```
Failed to get key _cltk from sessionStorage: SyntaxError: Unexpected token 'j', "jkl9..." is not valid JSON
```

**Repro.** Build an instance with **no namespace** — which is the correct configuration for any app whose
physical storage keys are frozen and cannot gain a prefix — then let the TTL sweep run on a page that also
loads a third-party script writing to `sessionStorage` (Microsoft Clarity writes `_cltk`):

```js
const storage = defineStorage();          // no namespace, so prefix === ''
// …anything that triggers the periodic sweep, or an explicit:
await storage.cleanupExpired();
```

**Root cause.** `SessionStorageAdapter.keysSync` selects its own keys with
`fullKey.startsWith(this.prefix)` (`src/adapters/web/SessionStorageAdapter.ts:226`). With no namespace the
prefix is the empty string, and **every string starts with the empty string** — so the adapter claims every
key in a storage area it shares with every other script on the page. `BaseAdapter.cleanupExpired`
(`src/core/BaseAdapter.ts:69-82`) then calls `get()` on each, and `getSync` runs `deserialize` — a
`JSON.parse` — over a value the library never wrote (`SessionStorageAdapter.ts:78`).

**Consequence.** `getSync` catches the parse failure and returns `null`, so nothing breaks — but it reports
it through `logger.error` first (`SessionStorageAdapter.ts:88`). Any consumer that routes its logger into an
error tracker therefore receives one report per foreign key per sweep, forever. On Trizlink that is Sentry,
and the noise is on every page a visitor loads.

🔴 **The failure is in the classification, not the parse.** A value that is not a `StorageValue` envelope on
a key this library never wrote is not an error — it is evidence the key belongs to somebody else, which is
the ordinary case in a shared storage area. Reporting it as a failure asserts something untrue about the
consumer's own data.

**Suggested fix.** Where the prefix is empty the adapter cannot identify its own keys by name, so it must
identify them by shape: treat a value that does not deserialize into a `StorageValue` envelope as *not ours*
— skip it silently in `keysSync` and `cleanupExpired`, and reserve `logger.error` for a key that carries our
envelope and still fails. A parse failure would then be a real defect again, which it currently cannot be.

**Why the consumer cannot work around it.** Trizlink's nine device storage keys are frozen
(`02-FROZEN-CONTRACTS.md`), so adding a namespace would change every physical key and sign every installed
user out. The namespace workaround recorded under ISSUE-01 is unavailable here by design.

#### ✅ Resolution — fixed in `2.9.0`, 2026-09-01

🔴 **Renumbered from a second `ISSUE-09` on filing into the resolved queue.** This entry and the
LabFlow/ClearHire one were both filed as `ISSUE-09`; that one was reported first (2026-08-25) and keeps
the number. A number is never reused.

**The reporter's suggested fix is what shipped, in the reporter's own words:** *"where the prefix is
empty the adapter cannot identify its own keys by name, so it must identify them by shape."* That is
exactly `isStorageEnvelope`. `keysSync` and the sweep skip anything that is not our envelope, and
`logger.error` is now reserved for a key that carries our envelope and still fails — so, as the report
put it, a parse failure is a real defect again, which it previously could not be.

**Verified against trizlink's exact configuration** (`src/services/storage.ts`, both instances verbatim —
`themeStorage` with `namespace: 'trizlink'`, `deviceStorage` with none):

| Check | Result on 2.9.0 |
|---|---|
| `logger.error` lines during a full sweep with `_cltk` present | **0** |
| Physical keys written | `trizlink-auth-storage`, `trizlink:logLevel`, `trizlink:theme` — **unchanged** |
| Pre-paint contract (`trizlink:<axis>` → `JSON.parse(raw).value`) | resolves, `"dark"` |
| `logger.ts` direct read of the bare `trizlink:logLevel` | resolves |
| Skip visible at `debug` level | yes, naming the key and the reason |

🔴 **The frozen contract is honoured: no key moved.** `02-FROZEN-CONTRACTS.md` §9 freezes trizlink's nine
device keys against renaming, and this release changes none of them — which is precisely why the
default-namespace option was deferred to 3.0.0 rather than shipped here. Trizlink needs a version bump
and no code change.

- [x] Fixed in version: `2.9.0` · date: `2026-09-01` · approach: shape-based ownership

---

### ISSUE-02 — `dist/package.json` declared the package name, so `npm publish` from `dist/` would ship the wrong tree

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-07-25 during the package-standard pass ·
**Affected:** every published version up to and including `2.8.3` · **Fixed in:** unreleased (next publish) ·
**Severity:** 🔴 critical — packaging

#### Symptom

Two `package.json` files in the repository declared `"name": "strata-storage"`:

```text
strata-storage  2.8.3  ./package.json
strata-storage  2.8.3  ./dist/package.json      ← generated by scripts/build.js, and shipped in the tarball
```

`npm publish` resolves the package from the **current working directory**. With a complete second manifest
inside `dist/`, `cd dist && npm publish` succeeds and publishes the contents of `dist/` as
`strata-storage@<version>` — no README of record, no `AI-INTEGRATION-GUIDE.md`, no native `ios/`/`android/`
sources — and npm reports success.

#### Root cause

`scripts/build.js` built a full distribution manifest and wrote it to `dist/package.json`, copying `name`,
`version`, `description`, `exports`, `author`, `license`, `repository`, `bugs`, `homepage`, `keywords`,
`peerDependencies`, `capacitor` and `engines` from the root manifest.

None of it was ever used. Consumer resolution is governed entirely by the **root** manifest's `exports`
map, which forbids deep imports into `dist/`, so the nested `exports` block was unreachable. The only
field doing work was `type: "module"`, and the root manifest already declares that.

This is the structural enabler of the **2.8.2 incident** (2026-06-30): a publish from a stale tree whose
compiled output was byte-identical to 2.8.1 but whose bundled documentation had reverted, dropping the
required `npx cap sync` instructions. It passed typecheck, lint, build and install, and sat as `latest`
for 25 days.

#### Fix

`scripts/build.js` now writes a two-field module marker and nothing else:

```json
{
  "type": "module",
  "sideEffects": false
}
```

With no `name` and no `version`, `npm publish` inside `dist/` fails immediately instead of succeeding
wrongly. `type` keeps the emitted `.js` files pinned to ESM and `sideEffects` keeps bundlers tree-shaking a
deep import; resolution behaviour is unchanged.

#### Verified

- `find . -name package.json -not -path '*/node_modules/*'` now reports exactly one `strata-storage`.
- `yarn build` green; all 13 `exports` targets still resolve on disk.
- The packed tarball installs into a clean directory and every entry point imports.

---

### ISSUE-03 — `CHANGELOG.md` was missing from the published tarball

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-07-25 · **Affected:** `2.8.3` and earlier ·
**Fixed in:** unreleased (next publish)

#### Symptom

`npm pack --dry-run` listed 117 files with no `CHANGELOG.md`, so an installed copy of the package carried
no version history — the one file a consumer reads to decide whether an upgrade is safe. That mattered
more than usual here, because 2.8.2's deprecation notice and the reason for it live in that file.

#### Root cause

`files` in `package.json` is an allowlist, and `CHANGELOG.md` was not on it. npm always adds
`package.json`, the README, the LICENSE and the `main` entry regardless of `files` — but **not** the
changelog. The `files` array named only `dist/`, `ios/`, `android/`, `scripts/`, the podspec and
`AI-INTEGRATION-GUIDE.md`, so the changelog was silently dropped.

#### Fix

Added `"CHANGELOG.md"` to `files`, plus `"README.md"` and `"LICENSE"` explicitly — the latter two were
already included implicitly, and naming them makes the intent readable rather than relying on npm's
defaults.

#### Verified

`npm pack --dry-run` now lists `CHANGELOG.md`, and it is present in the extracted tarball.

---

### ISSUE-04 — `package.json` metadata gaps: no `funding`, `homepage` pointed away from the docs, non-canonical `repository.url`

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-07-25 · **Affected:** `2.8.3` and earlier ·
**Fixed in:** unreleased (next publish)

#### Symptom

Confirmed against the live registry (`https://registry.npmjs.org/strata-storage/latest`):

```text
version: 2.8.3 | homepage: https://stratastorage.aoneahsan.com | funding: undefined
```

1. **`funding` absent** — npm's funding link and `npm fund` showed nothing for this package.
2. **`homepage` pointed at the marketing site**, so npmjs.com's primary link sent readers to marketing
   copy rather than to the documentation they were looking for.
3. **`repository.url` was `https://github.com/…` without the `git+` scheme prefix** npm expects for a git
   remote.

The repository URL itself resolves — `https://api.github.com/repos/aoneahsan/strata-storage` returns 200,
`visibility: public` — so the "Repository" link on npmjs.com was never broken.

#### Fix

```jsonc
"repository": { "type": "git", "url": "git+https://github.com/aoneahsan/strata-storage.git" },
"homepage": "https://stratastorage-docs.aoneahsan.com",
"funding": "https://aoneahsan.com/payment?project-id=strata-storage&project-identifier=strata-storage"
```

The marketing site remains linked from the README's Links table, so nothing became less discoverable.

#### Verified

Both URLs probed at 200; the funding link is the standard support form with both query parameters.

---

### ISSUE-05 — the post-install banner taught a superseded API and overclaimed Node support

**Status:** ✅ RESOLVED · **Reported + fixed:** 2026-07-25 · **Affected:** `2.8.3` and earlier ·
**Fixed in:** unreleased (next publish)

#### Symptom

`scripts/postinstall.js` runs on every install and prints the first code a new user sees. It showed:

```text
📚 Quick Start:
   import { Strata } from "strata-storage";
   const storage = new Strata();
   await storage.initialize();
   await storage.set("key", "value");
```

That still works, but it is not the documented entry point — the README teaches the default `storage`
instance, which needs no `initialize()` call. The banner also claimed the package "Works everywhere - Web,
Node.js, Mobile", which overstates Node: outside a browser only the `memory` adapter is available, so
nothing persists across processes. Its Capacitor branch mentioned `yarn cap sync` in passing rather than
presenting it as the required step it is.

Documentation drift inside the shipped tarball is precisely the failure class that produced the 2.8.2
incident, so the banner is treated as release content rather than decoration.

#### Fix

The snippet now matches the README's Quick Start exactly, the Capacitor branch leads with `npx cap sync`
and states plainly that native adapters fail on device without it, and the feature list no longer claims
first-class Node support.

#### Verified

`node scripts/postinstall.js` runs clean, and its snippet is the README's Quick Start body.

---

**Last updated:** 2026-07-25 (ISSUE-02 … ISSUE-05 resolved during the package-standard pass)
