# December 2026 dependency currency — Strata Storage

## Scope and release order

Refresh the published package's development graph and the tracked Capacitor 9 demo. The package is already published as 4.0.0 with a Capacitor 9 peer. Keep its six entry points, zero runtime dependencies, native storage formats, API 26/iOS 16 floors, and public API stable. The main session owns the package version, changelog, commit, npm publish, and sibling docs/website updates.

1. Read the package and demo manifests, lockfiles, the Capacitor 9 release tracker, current registry versions, TypeScript blocker, and native Android Gradle declarations. Check whether a proposed update changes a major or deprecates a used API.
2. Update `package.json`, `yarn.lock`, `example-apps/demo-app/package.json`, and its lockfile with stable supported versions. Keep `typescript ~6.0.3` because the current TypeScript ESLint parser peers `<6.1.0` and Capacitor CLI transpiles TypeScript configuration through the JavaScript compiler API. Update `.nvmrc` and the demo's Node/Yarn metadata to the current tested runtime. Keep Angular compiler in the development graph for a real JIT smoke-import of the packed Angular entry. Preserve the exact `sync:apps-config` script.
3. Bring the Android library and demo to current stable AGP/Gradle and Google Maven dependencies. Keep Android lint aborting on errors; fix any real Gradle warning at its source. Keep `docs/PACKAGES.md` and the mirrored `AGENTS.md` / `CLAUDE.md` package facts consistent with the resolved manifests. Avoid changing `EncryptedStorage` without a legacy-data migration and a device proof; its existing ISSUE-11/21 describes that separate storage-format work.
4. Run immutable installs and the package's full `yarn gates`; run the demo forced typecheck, build, Capacitor sync, and Android debug/R8 release. Check every exported path in a packed tarball and smoke-import the resulting package. Check the tarball's inclusion/secret policy. Main session performs independent final verification and publication.

## Data, security, and compatibility

No database/schema changes. Do not change native encrypted-storage file names, keys, ciphertext layout, permissions, or the published plugin ID. The tarball must contain only its allowlisted runtime and documentation files and no source maps or secrets. Do not remove TypeScript ESLint's typed and deprecation checks merely to adopt TypeScript 7.

## Success and recovery

Accept when the package and demo dependency graphs resolve to current stable supported versions, all six exports resolve from the pack, web and Android gates pass, and the installed package has the same storage API. If a gate fails, fix the supported API in this pass; if upstream has no supported path, record the exact blocker and recheck condition. Before publication the main session can restore the prior lockfiles and manifest constraints with a normal follow-up commit; a broken published version is deprecated and replaced, never unpublished or force-pushed.
