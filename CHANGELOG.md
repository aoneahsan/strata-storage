# Changelog

All notable changes to Strata Storage will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [5.0.1] - 2026-12-25

### Fixed

- **The encryption key cache has a limit.** Every encrypted write uses a new salt, so each one added a derived key that
  stayed in memory until the page closed. The newest 100 are kept.
- `rxjs`, which `strata-storage/angular` imports, is declared as an optional peer.
- README and AI guide links open the docs page directly, without a redirect.

### Changed

- The largest source files are split into smaller ones. What the package exports, and how it behaves, is the same.

### Deprecated

- **Options that never did anything are marked as such** (ISSUE-33): `native`, the top-level `cache`, `performance`,
  `debug.logOperations`, `debug.logPerformance` and `sync.interval`. They still type-check and are still ignored; the next
  major version removes them.

## [5.0.0] - 2026-12-24

Five fixes for cases where Strata carried on quietly while data was unreachable or unencrypted. Four of them change
what your code sees, so this is a major release.

### Breaking

- **A failed read throws.** `get()` on the four native stores, `localStorage`, `sessionStorage` and the Cache API used to
  answer `null` both when nothing was stored and when the read failed. A failure now rejects with the new
  `StorageReadError` (`code: 'STORAGE_READ_FAILED'`); `null` means nothing is stored. If you treat `null` as "signed
  out", you no longer sign people out over a locked key store.
- **`secure` never falls back to an unencrypted store.** With `defaultStorages: ['secure', 'localStorage']` and no native
  adapters registered, 4.x wrote the value to `localStorage`. 5.0 throws. Set `allowInsecureFallback: 'web'` to permit it
  in browsers only, or `true` to permit it everywhere. Any other store in the list that nothing registered is still
  skipped, with one console warning.
- **The ready-made `storage` moved to `strata-storage/default`,** with `ensureInitialized` and the default export.
  Importing `strata-storage` no longer builds an instance. Taking one small export from it now costs 0.3 kB gzipped, down
  from 20.4 kB. An app that calls `defineStorage()` still carries the web adapters, and grows by 0.9 kB.
- **`strata-storage/capacitor` imports `@capacitor/core` itself.** It used to look for the plugin on
  `window.Capacitor`, which works only after the app has loaded `@capacitor/core`. Before that, every native store
  reported itself unavailable, for good.
- **The plugin's browser version no longer offers `secure`.** It kept those values in plain IndexedDB.

### Changed

- **Android encryption uses keys held in the Android Keystore** (AES-256-GCM for entries, HMAC-SHA256 for their names)
  in place of Jetpack's deprecated `EncryptedSharedPreferences`. Values written by 4.x move to the new file the first
  time each is read; the old copy goes only after the new one is on disk. The Gradle deprecation note is gone. If your
  own native code opens the old file directly, read those values through Strata instead.
- Native errors carry their cause in the message.
- Development dependencies and the demo app are on current releases.

### Fixed

- A tab whose IndexedDB connection or Cache was closed by another tab reopens it on the next call. It used to fail until
  the page reloaded.
- iOS: the storage classes no longer mark methods `@objc` that Objective-C cannot represent, which the Swift compiler
  rejects. The iOS sources in this release have not been compiled; if your build reports an error, please open an issue.
- Android and iOS report a damaged SQLite row or file instead of treating it as missing.

### Deprecated

- **4.x is closed and gets no more releases.** Use 5.x. Steps: https://stratastorage-docs.aoneahsan.com/migration

## [4.0.1] - 2026-12-03

### Changed

- Updated the development dependencies and demo app to current supported releases, including Android Gradle Plugin 9.5.3, Gradle 9.9.3, Google Services 4.6.0 and AndroidX WebKit 1.18.0.
- Android library lint now fails on errors. The demo release build shrinks resources, which removes a lint warning and lets the AGP lint report complete.

The storage API, data formats, Capacitor 9 peer range and zero-runtime-dependency contract are unchanged.

## [4.0.0] - 2026-12-01

### Changed

- The native plugin now targets Capacitor 9, Android API 26 or newer, and iOS 16 or newer. Capacitor 8 apps can stay on 3.x, which gets no more releases.
- Android supplies its R8 consumer rules to host apps. The plugin build uses Android Gradle Plugin 9.4.1 and compiles against API 37.
- Development dependencies were updated to current supported stable releases. TypeScript remains on 6.0.3 while the lint parser does not support TypeScript 7.

## [3.1.7] - 2026-11-20

### Documentation

- The README opens with an "Available on" table: npm, the website, the docs, and the docs page listing every place Strata Storage is published. No code change.

## [3.1.6] - 2026-11-17

### Changed

- **Smaller bundles when encryption, compression or sync are off:** `Strata` now loads `EncryptionManager`, `CompressionManager` and `SyncManager` with a dynamic import inside `initialize()`, and only when the config enables that feature. A store that leaves them off no longer carries their code in the consumer's bundle (about 11 kB minified; in one consuming app the first load fell by 3.3 kB gzip). The API and runtime behaviour are unchanged: the managers already existed only after `initialize()`, and all three are still exported from the package root.

## [3.1.5] - 2026-11-16

Maintenance release: no API or runtime change.

### Changed

- **README:** the Node requirement line no longer says the consumer floor "matches `.nvmrc`". Consumers still need Node 24.13 or newer (`engines`); the repository itself builds on Node 26.13.1 LTS.
- **Tooling:** build, lint and test dependencies at latest stable on Node 26.13.1 LTS.

## [3.1.4] - 2026-10-31

### Fixed

- **Firebase adapter TypeScript selection:** `StorageType` now includes `firestore` and `realtime`, the names registered by the optional Firebase integration. Consumers can select either backend with `{ storage: 'firestore' }` or `{ storage: 'realtime' }` after setup without a type cast. Runtime behavior is unchanged.
- **Release documentation:** the README's changelog summary and direct-maintainer workflow now match the current release process.

## [3.1.3] - 2026-10-31

Documentation only: no code, API or `dist/` change.

### Changed

- **README:** the CI badge is gone (releases are built and verified locally; there is no hosted CI), and the
  Limitations section says the gates run before every release.

## [3.1.2] - 2026-10-30

No JavaScript or API change: `dist/` is equivalent to 3.1.1's.

### Removed

- **The `postinstall` script.** Installing the package no longer runs anything in your project; the setup
  steps it printed (including `npx cap sync` for Capacitor apps) are in the README's Quick Start.

### Changed

- **The `npx strata-storage` CLI moved from `scripts/` to `bin/`.** The command is unchanged.
- **Android:** the fallback `compileSdkVersion` and `targetSdkVersion` (used only when your app does not set
  them) are now 36. Your app's own values still win.
- **Build and gates:** `tsc` + `tsc-alias` replace the custom build script, and `yarn gates` runs typecheck,
  lint, build and a Vitest suite against the built `dist/` (the storage-ownership predicate and the README
  version row).

## [3.1.1] - 2026-10-21

### Fixed

- **Same-key raw imports preserve the migrated value** (ISSUE-14). When `keyPrefix: false` makes the named raw source and destination the same physical key, `importRawSync` now keeps the newly written Strata envelope instead of deleting it. Distinct-key imports still remove the source only after the destination write succeeds.

## [3.1.0] - 2026-09-24

### Added

- **`importRawSync(rawKey, key, options)`** — adopt ONE foreign `localStorage` / `sessionStorage` entry,
  named by its exact physical key, into a strata key, deleting the original. The migration path for data
  written by something other than this library (a pre-strata zustand store, a raw `setItem`), which the
  implicit paths deliberately never adopt. The raw string is kept as-is; an existing value at `key` wins and
  nothing is moved. Found while moving ZTools' 22 zustand stores onto strata.

### Fixed

- **`sessionStorage` keys were not prefixed** (ISSUE-13). 3.0.0 documented both web areas as written under
  `strata:`, but `SessionStorageAdapter`'s constructor defaulted its prefix to `''`, overriding the shared
  default. It now uses `DEFAULT_WEB_KEY_PREFIX`; existing bare envelope keys migrate themselves on read.

## [3.0.1] - 2026-09-24

### Fixed

- **Android: consuming apps on current AGP failed to configure `:strata-storage`** (ISSUE-12).
  `android/build.gradle` referenced `getDefaultProguardFile('proguard-android.txt')`, which current Android
  Gradle Plugin versions reject at configuration time because it includes `-dontoptimize` — so the whole
  app build failed even though the library sets `minifyEnabled false`. Now uses
  `proguard-android-optimize.txt`, like every official Capacitor plugin. No JavaScript or API change.

## [3.0.0] - 2026-09-01

**Breaking: the web adapters now prefix their keys with `strata:`.** One line restores the old behaviour,
and existing data migrates itself on read — but read the migration notes before upgrading, because a
consumer that reads a physical key from outside this library must opt out.

### Breaking

- **`localStorage` and `sessionStorage` keys are now written under `strata:`.** `DEFAULT_WEB_KEY_PREFIX`
  is exported. Before this release the default prefix was the empty string, so this library's keys sat
  unprefixed among every other script's on the origin. 2.9.0 made that *safe* — a key is ours only if its
  value is a `StorageValue` envelope — and this makes it *tidy*, so our keys are identifiable by name too.
  - `cookies` are unchanged: they already defaulted to `strata_`, and moving them would break existing
    cookies for no gain.
  - `indexedDB` and `cache` own a named store, `memory` owns its own Map, and the URL adapter already
    prefixes its params. None of them can collide with another script's keys, so none of them change.
  - `namespace` is a separate mechanism and is unaffected. The physical key is
    `<keyPrefix><namespace>:<key>`.

### Added

- **`keyPrefix`** — set `false` (or `''`) for the pre-3.0 behaviour, or a string for your own prefix. A
  per-adapter `adapters.localStorage.prefix` still wins over it.
- **`migrateLegacyKeys`** (default `true`) — adopt pre-3.0 unprefixed entries on read.

### Migration

**Most consumers need to do nothing.** On a miss at `strata:<key>`, the adapter looks for the bare `<key>`
and, if the value is one of ours, moves it under the prefix and returns it. Your data stays reachable.

Three properties of that migration, each verified in a browser:

- **It is per key, on read — never a bulk sweep.** A sweep would adopt every unprefixed envelope on the
  origin, including keys belonging to an instance that opted out or to a sibling app still on 2.x.
- **It never adopts a value that is not ours** — the 2.9.0 envelope check is what makes it safe at all.
  A planted `_cltk` is left exactly where it is.
- **It never overwrites.** A value already at the prefixed key wins and the legacy entry is left alone.

🔴 **Take `keyPrefix: false` if anything outside this library reads a physical key directly** — a
pre-paint theme script that runs before any module loads, or a logger reading its own level. Those
readers know the exact key name, and a prefix changes it underneath them. Migration keeps the *data*
reachable through this library; it cannot fix a hard-coded reader.

```typescript
// Frozen physical key names, or an external reader — keep 2.x behaviour:
export const storage = defineStorage({ keyPrefix: false });
```

🔴 **Two applications sharing one origin, one still on 2.x:** set `migrateLegacyKeys: false` on the
upgraded one, so it does not move keys the other still reads. Better, give each app a `namespace` —
they were already colliding before this release.

### Fixed

- **A live timer no longer keeps a Node process alive.** `setInterval` holds the event loop open, so a
  short-lived script — a build step, a CLI, an SSR warmup — that created an instance never exited unless
  it also called `close()`. Measured: a script doing one `set`/`get` hung until killed at 120s, and now
  exits immediately. All three timers (adapter TTL, cross-adapter cleanup, auto-backup) are `unref`'d;
  it is a no-op in browsers.

## [2.9.0] - 2026-09-01

Closes the entire consumer-reported issue queue — six entries from five projects (LabFlow, ClearHire,
HabitForge, LifeWell, Trizlink). **No API changes and no data migration**: every key stays exactly where
it is.

### Fixed

- **A web adapter no longer treats another application's keys as its own** (ISSUE-01, ISSUE-09).
  `localStorage`, `sessionStorage` and cookies are shared with every other script on the origin, and the
  default key prefix is empty — so `startsWith(prefix)` matched *every* key there. An adapter now
  identifies its own data by **shape**: a key counts as ours only if its stored value deserializes into a
  `StorageValue` envelope. Consequences, all measured in a browser against 2.8.5 and again after:
  - The permanent error stream is gone. `[strata-storage] Failed to get key _cltk from sessionStorage:
    SyntaxError…` (Microsoft Clarity's session key) and the same message for a consumer's own
    `logger-level` no longer occur. **A foreign value is not an error** — it is evidence the key belongs
    to somebody else, which is the ordinary case in a shared area, so it is skipped and reported at
    `debug`. `logger.error` is now reserved for a key carrying *our* envelope that still fails, and for a
    genuine storage-access fault (private mode, a blocked origin).
  - `keys()` no longer returns keys this library never wrote.
  - 🔴 **`cleanupExpired()` no longer deletes another application's data.** A foreign key holding valid
    JSON with a past `expires` was removed by the TTL sweep. Earlier notes in the issue queue recorded
    this path as latent; driving the repro in a real browser showed it firing, so it was live.
  - 🔴 **`clear()` no longer wipes the origin.** With an empty prefix the unfiltered branch deleted every
    key present, including other applications'. It now removes only entries we wrote.
- **An unscoped `subscribe()` no longer throws** (ISSUE-07). `Strata.subscribe` fanned out across every
  registered adapter, and `indexedDB`, `cookies` and `cache` — all registered by default — throw
  `NotSupportedError: Operation 'subscribe' is not supported by indexedDB adapter`. The documented
  "omit options to hear every adapter" form therefore killed application boot on any default instance.
  Non-observable backends are skipped; an observer that hears fewer backends is the right outcome when
  some cannot speak. Naming a non-observable backend explicitly now warns instead of failing silently.
- **Per-adapter configuration actually reaches the adapter** (ISSUE-08).
  `defineStorage({ adapters: { localStorage: { prefix: 'app:' } } })` was a silent no-op — the isolation
  advice the README gave and the fleet skill taught, doing nothing. The adapter honoured
  `initialize({ prefix })` all along; the config path to it did not cover the **synchronous** API, which
  is deliberately usable before initialization completes. Adapters now apply configuration synchronously
  at registration, so `setSync`/`getSync` issued before `initialize()` resolves use the configured prefix
  instead of writing to the bare key.
- **`defaultStorages` now protects the synchronous path too** (ISSUE-08, related finding). It reads as an
  ordered fallback list and behaved as one only for the async API: with `localStorage` unavailable,
  `defineStorage({ defaultStorages: ['localStorage','memory'] }).setSync(...)` still selected
  `localStorage` and threw rather than falling through to `memory`.
- **`clear({ expiredOnly: true })` was a guaranteed no-op** on `localStorage`, `sessionStorage` and
  cookies. It filtered the output of `keysSync()`, which excludes expired entries — so it inspected
  exactly the set that could never match.
- **`cleanupExpired()` reported `0` while doing the work.** On these adapters the reaping happened as an
  undocumented side effect of enumeration; the count is now real.
- **`size()` on `LocalStorageAdapter` read `window.localStorage` directly** instead of the adapter's own
  storage area, so every inherited method was wrong for `sessionStorage` until the subclass
  re-implemented it.
- **Cross-tab `storage` events could never match for `sessionStorage`.** The listener compared against
  `window.localStorage` by name rather than the adapter's own area.
- **`setLogLevel` / `getLogLevel` are now exported.** The logger documented `setLogLevel('debug')` as a
  supported control, and it was unreachable from the package entry point. This matters as of this
  release: skipped foreign keys are reported at `debug`, so raising the level is how a consumer answers
  "why is my key missing from `keys()`?".
- **The repo's own version claims contradicted each other** (ISSUE-06). `CLAUDE.md` asserted npm `latest`
  was `2.8.2` (a bad release) with `2.8.3` "awaiting publish", while `docs/MANUAL-TASKS.md` recorded that
  publish as done and `package.json` was two releases further on. The version prose is now a pointer to a
  single home, and **the build fails** when the README's at-a-glance version row disagrees with
  `package.json` — the row is what npm renders, and it had already shipped stale once.

### Changed

- **`adapters: { <name>: false }` now opts an adapter out of *registration*, not just initialization.**
  Registering an adapter the instance never uses still costs a TTL sweep over a storage area it does not
  own. 🔴 `defaultStorages` is **not** this switch — it is the preference order for choosing the *default*
  adapter, while multi-adapter operations deliberately span everything registered. That distinction was
  undocumented, and reading `defaultStorages` as a registration allow-list is what produced ISSUE-09.
- **`SessionStorageAdapter` shrank from 303 lines to 64.** It re-implemented ~230 lines that differed from
  its parent only by naming `window.sessionStorage`, while the parent already routes every read and write
  through `getStorage()`. That duplication is why one defect became two issue numbers: the copy carried
  its own error call, so fixing the `localStorage` path left the `sessionStorage` path untouched.

### Added

- `isStorageEnvelope(value)` is exported — the predicate deciding whether a stored value was written by
  this library, useful when auditing a shared storage area.
- Two build gates, run by `yarn build`: the ownership predicate is asserted over 18 cases (including the
  real-world foreign values above), and the README's version row is checked against `package.json`. Both
  were watched failing against two differently-shaped planted defects each before being trusted.

### Notes for upgraders

Nothing moves and no migration is required. Behaviour that changes: `keys()` and `clear()` now see only
this library's own entries, which is the fix rather than a regression. If you relied on an empty-prefix
instance enumerating or clearing foreign keys, target those keys directly instead.

A future **3.0.0** will give the web adapters a real default key prefix, built on this release's shape
check, with migrate-on-read and an opt-out for consumers whose physical key names are frozen.

## [2.8.5] - 2026-07-25

### Fixed

- **The README stated the previous version.** The at-a-glance `Version` row is a static duplicate of
  `package.json.version`, so it drifted the moment the version was bumped — it shipped stale in eight of the
  fleet's packages at once. The row, and any native version string, now move with the release.

## [2.8.4] - 2026-07-25

Documentation, metadata and packaging pass — **no runtime code changes**, no API changes. Brings the
package to the house documentation standard and closes three packaging defects.

### Fixed

- **`dist/package.json` no longer declares `name: "strata-storage"`.** The build wrote a complete second
  manifest into `dist/`, carrying the package name and version. Two manifests sharing one name means
  `cd dist && npm publish` succeeds and ships the wrong tree under the real package name — the structural
  cause of the 2.8.2 incident. `dist/package.json` is now a two-field module marker
  (`{ "type": "module", "sideEffects": false }`), so that publish fails immediately for want of a name.
  Resolution is unaffected: it is governed entirely by the root manifest's `exports` map.
- **`funding` added** to `package.json`, so npm and `npm fund` surface the support link.
- **`CHANGELOG.md` now ships in the tarball.** It was absent from the `files` allowlist and npm does not
  add it automatically, so installed copies had no version history. `README.md` and `LICENSE` are now
  listed explicitly too.
- **`homepage` points at the documentation site** (`stratastorage-docs.aoneahsan.com`) rather than the
  marketing site, so npmjs.com's primary link lands on the docs. The marketing site remains linked from
  the README.
- **`repository.url` uses the `git+https://` form** npm expects for a git remote.

### Changed

- **README rewritten to the canonical package pattern** — anchored, linkable sections; a table of
  contents; absolute links throughout (npm renders the README outside the repo, where relative links are
  dead); and new **Limitations** and **Troubleshooting** sections that state plainly what the package does
  not do: ESM-only, no automated test suite, non-cryptographic integrity checksums, minimal Node support,
  and the open `ISSUE-01` empty-prefix defect with its `prefix` mitigation.
- **`description` shortened** to `One storage API across web, iOS and Android — zero runtime
  dependencies.`, matching the README's one-line promise.
- **`keywords` trimmed from 16 to 12** and normalised to lower case.
- **`.npmignore` deleted.** `files` is an allowlist and already governed the tarball completely — verified
  by comparing `npm pack --dry-run` file lists with and without the file, which were identical. Keeping a
  denylist alongside it only risks disagreement.
- **`dist/README.md` is no longer generated**, removing a duplicate copy of the largest text file in the
  tarball.
- Added `assets/logo.svg` as the brand master, and `docs/PACKAGES.md` as the dependency inventory.

## [2.8.3] - 2026-07-25

Documentation and metadata release — **no runtime code changes**, no API changes. Restores the
documentation that 2.8.2 reverted, and repoints the docs links at the standalone documentation site.

### Fixed

- **Restored the native-setup documentation that 2.8.2 dropped.** The README and the AI Integration
  Guide again document the required `npx cap sync` step and the `registerCapacitorAdapters(storage)`
  helper. Without `cap sync` the native adapters (`secure`, `sqlite`, `preferences`, `filesystem`) do
  not work on-device, so 2.8.2 shipped a materially misleading omission for Capacitor apps.
- **`bugs.url` routes to GitHub Issues again** (`https://github.com/aoneahsan/strata-storage/issues`),
  as in 2.8.1. The marketing-site contact form remains a secondary channel.
- Corrected stale version strings — the README still advertised `2.8.0`.

### Changed

- **The documentation site now lives in its own repository:**
  [aoneahsan/strata-storage-docs](https://github.com/aoneahsan/strata-storage-docs) →
  <https://stratastorage-docs.aoneahsan.com>. README links now point at the hosted site instead of
  in-repo `./docs` paths, and this repository's `docs/` holds internal records only.

## [2.8.2] - 2026-06-30

⚠️ **Published in error — superseded by 2.8.3. Prefer 2.8.1 or 2.8.3.**
**Deprecated on npm 2026-07-25**, so installing it now prints a warning pointing at 2.8.3.

Released ~55 minutes after 2.8.1 from a stale working tree. The compiled output is byte-identical to
2.8.1 (no runtime code changed, no API changed), but the **bundled documentation reverted to a
pre-2.8.1 state**: the `npx cap sync` native-setup step and the `registerCapacitorAdapters()` helper
were removed from both the README and the AI Integration Guide, and `bugs.url` was pointed at the
marketing-site contact form. The version bump was never committed or tagged here, which is why this
file carried no entry for it until 2.8.3 reconstructed one by diffing the published tarballs.

## [2.8.1] - 2026-06-30

Documentation and metadata release — **no runtime code changes**, no API changes. Safe drop-in
upgrade from 2.8.0.

### Changed

- **Bug reports now route to GitHub Issues.** `package.json` `bugs.url` →
  `https://github.com/aoneahsan/strata-storage/issues`, and the README "Support" section leads with
  opening a GitHub issue (the marketing-site contact form remains a secondary channel).
- **AI Integration Guide refreshed to 2.8.1** and made more complete for AI coding agents:
  the Capacitor section now documents the required `npx cap sync` native-setup step and the
  `registerCapacitorAdapters(storage)` helper, and a troubleshooting entry covers the TypeScript
  `moduleResolution: "bundler" | "nodenext"` requirement for the typed subpath exports
  (`strata-storage/react` · `/vue` · `/angular` · `/capacitor` · `/firebase`).
- **README** gained a `npx cap sync` note in the iOS/Android section, an explicit GitHub repo link,
  and a cleaned-up Links/Support section (removed a stray internal auto-generated links block).

## [2.8.0] - 2026-06-27

Licensing change — **Strata Storage is now released under the MIT License** (relicensed from
Apache-2.0). MIT is the most widely adopted permissive open-source license, with no patent or
attribution-in-docs clauses; the only condition is retaining the copyright and license notice. This
is a *loosening* of terms and requires no code changes on your part.

### Changed

- **License: Apache-2.0 → MIT.** The `LICENSE` file now contains the standard MIT text, and the
  `license` field in `package.json` is `"MIT"`. The previous non-standard "Additional Terms" appended
  to the Apache license have been removed; the "Strata Storage" name remains a trademark of the
  maintainer (covered by trademark law, not the code license). Versions published at or before 2.7.1
  remain available under Apache-2.0 — only 2.8.0 and later are MIT.
- **Repository secret posture for public release.** `.gitignore` now ignores real `.env` files and
  tracks only `*.env.example` templates (the repo previously tracked real env files as a private
  repo). A pre-publication audit of the working tree and full git history confirmed no real secrets
  are present.

## [2.7.1] - 2026-06-25

Correctness release: an internal audit found several defects in 2.7.0 —
including a broken TypeScript types entry, a silent compression data-loss bug,
and a TTL-expiry crash — all fixed here. No manual migration is required
(legacy compressed values still decode).

### Fixed

- **Published types were unusable** — `dist/index.d.ts` re-exported from a
  non-existent `./types.js`, so `import type { … } from 'strata-storage'` failed
  to compile for every TypeScript consumer under `nodenext`/`bundler`. The build
  now resolves directory-barrel imports to `/index.js`.
- **Compression silently corrupted non-Latin1 data** — the bundled LZ codec
  misread any character ≥ U+0100 (CJK, emoji, many symbols) above the
  compression threshold, returning garbage or throwing on read. The codec now
  operates over UTF-8 bytes with fixed-width tokens. Values compressed by ≤ 2.7.0
  still decode via a legacy read path, so **no data migration is needed**.
- **TTL expiry could crash** — reading an expired entry on
  localStorage/sessionStorage/cookie recursed `getSync → removeSync` into a stack
  overflow (Cache hung asynchronously). This fired on its own via the periodic
  TTL cleanup. Removal now reads the raw stored value without re-triggering the
  expiry path, and only when a change listener needs the old value.
- **Firebase** — Firestore/Realtime writes threw on `undefined` wrapper fields
  (`expires`/`tags`/`metadata` on a plain write); those are now stripped before
  writing. `enableFirebaseSync()` now attaches the adapters to the active set, so
  a top-level `subscribe()`/`keys()`/`clear()`/`size()` includes them
  immediately.
- **Namespace isolation** — keys containing `:` could collide across namespaces
  (`ns 'a' + key 'b:c'` vs `ns 'a:b' + key 'c'`); namespace prefixes are now
  encoded so they can never alias.
- **Default storage** — a bare `new Strata({})` / `defineStorage()` with no
  config defaulted to memory-only; it now prefers persistent backends first
  (`localStorage → indexedDB → sessionStorage → memory`), matching the default
  `storage` singleton and the documented behavior.
- **Conflict resolution** — the default `'latest'` cross-tab strategy now keeps
  the most-recent write by timestamp (tabs converge) instead of last-received.
- **Cross-tab `clear()`** now propagates to non-localStorage backends
  (memory/indexedDB/cache), matching `set`/`remove`.
- **Failed `initialize()`** no longer caches the rejection permanently — a later
  call can retry.
- **Query** — `$nin` now handles array-valued fields correctly; exclusion-mode
  projection (`{ field: 0 }`) now actually excludes; projection paths are
  prototype-pollution-safe. `clear({ expiredOnly })` now reclaims rows on SQLite.
- **Migration** — rolling back across a migration with no `down()` now throws
  instead of silently lowering the stored version without reverting data.
- **TTL `expireAfter`** is now past-guarded like `expireAt`, and the pre-init
  expiration fallback matches `TTLManager` precedence.
- **Cookie & Cache adapters** now use the shared serialize/deserialize, so
  `Date`/`Map`/`Set` values round-trip with the same fidelity as localStorage.
- **Memory adapter** clones via `structuredClone`, so `Map`/`Set`/typed arrays
  round-trip (its advertised `binary: true` now holds).
- **Cookie** rejects key names containing cookie-separator or control characters
  (cookie-attribute / extra-cookie injection hardening).

### Documentation

- Rewrote the Docusaurus API reference and AI-agent docs to match the real API:
  corrected the error-class hierarchy (all extend `StrataError`), the `query()`
  data model (matches the decoded value's bare fields — wrapper fields aren't
  queryable), TTL/sync/compression config field names, the `StorageChange` shape
  (no `type` field), the real React/Vue hooks, and the valid import subpaths.
  Removed inaccurate API references throughout the guides and examples.
- `llms-full.txt` is now regenerated by the docs `build` script (the `prebuild`
  hook did not run under Yarn 4), so it cannot go stale.

## [2.7.0] - 2026-06-24

Audit-driven correctness and truthfulness release: documented behavior now
matches the code across the core engine, web/native adapters, and integrations.

### Fixed
- Combined `compress` + `encrypt` write/read pipeline now round-trips correctly.
- `clear({ olderThan })` is honored instead of being ignored.
- Key/value validation is enforced (invalid keys/values are rejected clearly).
- `close()` now resets internal state so the instance can be re-initialized.
- `import()` and `snapshot()`/`restore()` round-trip metadata (TTL, tags, etc.).
- Auto-backup no longer self-nests (backups of backups).
- `QueryOptions` (`limit`/`skip`/`sort`/`select`) are honored by `query()`.
- `query()` now decodes (deserialize/decompress/decrypt) returned results.
- Multi-adapter TTL cleanup runs across every registered adapter.
- Namespace key isolation is implemented (namespaced keys no longer collide).
- Encryption works in Node/SSR (no reliance on browser-only globals).
- Plugin web option forwarding: web plugin now forwards per-call options.
- `SessionStorageAdapter` uses the shared serialize helper (consistent encoding).
- iOS preferences are scoped to the plugin (no full `UserDefaults` domain wipe).
- Android secure storage rejects API < 23 with a clear error (secure storage
  requires API 23+).
- Android filesystem adapter uses atomic writes (staging + rename).
- Android preferences/secure adapters round-trip the full `StorageValue` wrapper.
- `scripts/configure.js` ESM fix.

### Changed
- Default storage preference order is now persistent-first.
- **Compression is restricted to the `lz` algorithm** — `gzip` was never
  implemented; the option type is now `algorithm?: 'lz'`.
- SQLite `transactional` flag is set to `false` (batch writes are best-effort,
  not wrapped in a single transaction).
- Lint configuration split for clearer rule scoping.
- `firebase` is declared as an optional peer dependency.
- Added a `./package.json` entry to the package `exports` map.

### Removed
- Dead `strategy` config option and the unused `StorageStrategy` type
  (type cleanup; this never affected runtime behavior).

### Security
- **Authenticated AES-CBC (Encrypt-then-MAC).** CBC-encrypted payloads now carry
  an HMAC-SHA256 tag over `iv ‖ ciphertext` (computed with a separate,
  domain-separated derived key) that is verified *before* decryption, closing a
  ciphertext-malleability gap. **Breaking for pre-existing CBC ciphertexts
  only**: data written before this release has no tag and now fails closed with
  a clear "re-encrypt" error on read. **AES-GCM data — the default — is
  unaffected.** Migration: re-encrypt affected values (read with the old build,
  write with the new one) or switch them to GCM.
- **PBKDF2 default raised to 600,000 iterations** (was 100,000). Backward
  compatible — the iteration count stored with each ciphertext is used on
  decrypt, so existing data still opens.
- **Password no longer retained as a key-cache key** — derived-key cache entries
  are keyed by a hash, not the raw passphrase.
- **`generatePassword` is now unbiased** (rejection sampling instead of modulo).
- **Cross-tab sync hardening** — origin IDs use `crypto.randomUUID()` and inbound
  `BroadcastChannel` messages are validated before use.
- **Query `getNestedValue` matches own properties only** (no prototype-chain
  traversal).
- **SQLite identifiers are validated and rejected, not sanitized.** `database`
  and `table` (the only values that cannot be SQL-bound) must match
  `^[A-Za-z_][A-Za-z0-9_]*$`; a non-conforming name is rejected with a clear
  error at the public boundary instead of being silently stripped. The native
  iOS/Android layers apply the same allow-list as defense-in-depth. All other
  values remain bound parameters.

### Performance
- **SQLite `keys()`/`query()` no longer do an N+1 of native round-trips.** The
  native layer filters expired rows in SQL and `query()` returns the full value
  wrapper for every non-expired row in a single round-trip; the adapter dropped
  its per-key `get()` loops. A new native `cleanupExpired` reclaims expired rows
  in one `DELETE` on the TTL tick.
- **Native adapters skip the read-before-write when nobody is observing.**
  `set()`/`remove()` only fetch the previous value (an extra bridge round-trip)
  when a change subscriber is attached.

## [2.6.1] - 2026-05-29

### Documentation
- README and `AI-INTEGRATION-GUIDE.md` refreshed to surface the 2.6.0 features
  that landed but were not yet covered in the bundled docs: SQLite multi-store
  (`(database, table)` isolation), the native filesystem backend, and the
  `size(true)` byte breakdown. Both now link the new
  `docs/guides/platforms/device-verification.md`.
- The `package-polish-v2.5` tracker's `phase09.5` items are marked shipped
  (delivered in 2.6.0); kept for resumable history.

### Maintenance
- Bumped 5 devDependencies to their latest patches: `@angular/common`,
  `@angular/core`, `@angular/forms` 21.2.14 → 21.2.15;
  `eslint-plugin-prettier` 5.5.5 → 5.5.6; `vue` 3.5.34 → 3.5.35. devDeps only,
  no runtime change.

### Notes
- **No runtime or API change vs 2.6.0.** This release republishes the package
  with up-to-date bundled documentation so consumers browsing npm see the
  current feature set. The native iOS/Android code paths still require
  on-device verification (see device-verification guide).

## [2.6.0] - 2026-05-27

### Added
- **SQLite multi-store** — the `database` and `table` options are now honored on
  iOS and Android, so multiple independent SQLite stores (distinct database files
  and/or tables) no longer collapse into a single physical table. Use separate
  `defineStorage` instances (or distinct `database`/`table` config) to keep
  stores isolated.
- **Native filesystem backend** — `FilesystemAdapter` now works on iOS and
  Android (it was previously unavailable on every platform). One file per key
  under the app's documents/files directory (`strata_storage/`), storing the full
  value wrapper as JSON, with atomic writes; `isAvailable()` now returns `true`.
- **`size(true)`** — native SQLite and filesystem backends now
  return the `{ keys, values, metadata }` byte breakdown (the flag was previously
  ignored, returning only `{ total, count }`).

### Fixed
- **SQLite value round-trip** — native `get` now returns the full `StorageValue`
  wrapper (`{ value, created, updated, expires, tags, metadata }`) instead of a
  raw blob, so TTL, tags, and metadata survive a write→read cycle on iOS and
  Android. Corrupt/legacy rows are treated as a miss instead of throwing.
- **Filesystem key/temp-file collision** — in-flight temp files now live in a
  reserved staging subdirectory, so a key whose name resembles a temp file (e.g.
  `"backup.tmp"`) is never skipped by `keys()`/`size()` or wrongly deleted by
  `clear()`.
- **`size().total` consistency** — native backends now include key bytes in
  `total`, matching the web adapters' convention.
- **iOS SQLite bind safety** — text/blob binds use `SQLITE_TRANSIENT`, removing a
  latent use-after-free for transient Swift buffers.

### Changed
- **`androidx.security:security-crypto`** upgraded `1.1.0-alpha06` → `1.1.0`
  (stable). The `EncryptedSharedPreferences` / `MasterKey` API is unchanged.
- The native SQLite database file now resolves from the `database` option
  (default `strata_storage` → `strata_storage.db`); table identifiers are
  sanitized to `[A-Za-z0-9_]`. Stored values remain bound parameters.
- Marketing website tooling migrated to Yarn 4 (Corepack).

### Notes
- The native iOS/Android changes in this release are code-complete and reviewed
  but require on-device verification — follow
  `docs/guides/platforms/device-verification.md`. Web/browser functionality is
  validated by the quality gates (typecheck + build + lint); the project ships no
  automated test runner.

## [2.5.0] - 2026-05-26

### Added
- **Framework-agnostic, provider-free usage** — `defineStorage()` returns a
  ready-to-use instance you can create once and use anywhere, with no
  Provider/DI required (Zustand-style). `createStrataHooks(instance)` (React),
  `createStrataComposables(instance)` (Vue), and `provideStrata(instance)`
  (Angular) bind to a created instance; the Provider/Plugin/Service APIs remain
  optional.
- **Synchronous API** — `getSync`/`setSync`/`removeSync`/`hasSync`/`keysSync`/
  `clearSync` for sync-capable adapters (memory, localStorage, sessionStorage,
  cookies, url). Async-only backends (indexedDB, cache, native) throw a clear
  error; sync set with encrypt/compress also throws (those are async).
- **URL-state adapter** (`URLAdapter`) — persist state in the query string
  (default) or hash fragment, with `popstate`/`hashchange` change events.
- **Disaster recovery** (all opt-in) — FNV-1a integrity checksums with
  corruption detection, durable write-verify-readback, mirroring to backup
  adapters with read-repair, and `snapshot()`/`restore()` plus scheduled
  `autoBackup`.
- Exported integrity helpers (`computeChecksum`/`verifyChecksum`) and error
  classes (e.g. `IntegrityError`) for `instanceof` use.

### Fixed
- **The React/Vue/Angular entry points are now actually built and shipped** —
  `strata-storage/react|vue|angular` previously resolved to files that were
  never compiled into `dist/`, so every framework import failed.
- Multi-adapter operations (`keys`/`clear`/`size`/`subscribe` with no explicit
  `storage`) now span all registered adapters instead of only the default.
- Cross-tab sync now applies received changes to local memory/IndexedDB/cache
  adapters (previously broadcasts were sent but never applied).
- AES-CBC now uses a correct 16-byte IV.
- Security: prototype-pollution guards in deep-merge/import/restore, ReDoS-capped
  regex, and `SameSite=Lax` + automatic `Secure` cookie defaults.
- iOS native plugin now registers with Capacitor (it had no registration and was
  non-functional); added missing native methods on iOS and Android; Keychain
  accessibility hardened.

### Changed
- All diagnostic output now routes through a level-gated internal logger
  (default `warn`); the library no longer writes to the consumer console by
  default. Toggle with `new Strata({ debug: { enabled: true } })`.
- Dependencies updated to latest stable (including TypeScript 6 and ESLint 10).
  The default instance initializes lazily, so importing the package performs no
  I/O. Current quality gates are typecheck, build, lint, and CI; the project no
  longer ships an automated test runner.

## [2.1.0] - 2024-01-30

### Added
- Complete native iOS implementation (Swift)
- Complete native Android implementation (Java)  
- Enhanced error messages for platform-specific functions
- Comprehensive JSDoc documentation for all public APIs
- Pattern matching support for `keys()` and `clear()` methods
- Prefix support for clearing storage
- Apache 2.0 license with patent protection
- Security policy (SECURITY.md)
- Contributing guidelines (CONTRIBUTING.md)
- Support documentation (SUPPORT.md)
- Code of Conduct
- Issue templates

### Fixed
- iOS and Android method signature consistency
- Android constructor issues for SharedPreferences and EncryptedStorage
- TypeScript type warnings throughout codebase
- Platform detection for Capacitor environment
- Web plugin error messages now suggest alternatives

### Changed
- License from MIT to Apache 2.0
- Documentation moved to organized folders (.github/, docs/)
- Improved README with comprehensive feature links
- Project status updated to "Production Ready"

### Documentation
- Added caching patterns guide
- Added session management patterns
- Added TTL feature documentation
- Enhanced all adapter documentation
- Improved API reference with examples

## [2.0.4] - 2024-01-29

### Added
- Provider-less architecture (like Zustand)
- Zero-dependency implementation
- Dynamic adapter loading
- Comprehensive documentation structure

### Fixed
- Bundle size optimizations
- Tree-shaking improvements

## [2.0.2] - 2024-01-28

### Fixed
- Added missing LICENSE file
- Added .npmignore file to exclude unnecessary files from npm package

## [2.0.1] - 2025-08-06

### Fixed
- Fixed BaseAdapter and StorageAdapter interface mismatch where `subscribe` and `close` methods were incorrectly marked as optional
- Fixed adapter initialization flow to prevent double initialization
- Fixed "No available storage adapters found" error by improving adapter detection and initialization
- Memory adapter now correctly works as fallback
- Improved error messages to show which adapters were tried and which are registered

### Added
- Complete React + Capacitor example app with comprehensive testing interface
- Test coverage for all web storage adapters (Memory, LocalStorage, SessionStorage, IndexedDB, Cache, Cookies)
- Visual test interface showing real-time operation status
- Support for Android and iOS platforms in example app

### Changed
- Default storage preference order now includes multiple fallbacks: memory, localStorage, sessionStorage, indexedDB
- Singleton storage instance now properly initializes on first use
- Better TypeScript types for storage operations

### Documentation
- Added comprehensive example app documentation
- Updated README with link to working example
- Added test results showing all adapters working correctly

## [2.0.0] - Initial 2.x release
- Initial implementation of Strata Storage
- Zero-dependency architecture
- Universal storage API
- Multiple adapter support
