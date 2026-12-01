# Capacitor 9 package migration

## Objective and order

Release Strata Storage with verified Capacitor 9 support before moving to Capacitor Auth Manager, Native Update, and one production consumer at a time. The owner reviews each published package before the next begins. This record covers Strata Storage only.

## Implementation

1. In `package.json` and `yarn.lock`, update stable development dependencies, including Capacitor 9, while retaining the measured TypeScript 6 blocker. Keep the optional Capacitor peer broad enough for verified Capacitor 8 and 9 consumers; retain zero core runtime dependencies and all six exports.
2. In `android/build.gradle`, adopt the Capacitor 9 plugin guide: AGP 9.4.1, root property lookups, API 26 minimum and 37 compile default, no library target SDK, and exported consumer R8 rules. Check all Android code against removed Capacitor APIs. In `StrataStorage.podspec` and `ios/Plugin/**`, set the iOS 16 minimum and replace any removed Capacitor APIs. Do not add an unverified platform or new script.
3. Update `docs/PACKAGES.md`, `CHANGELOG.md`, README version and peer guidance, and the issue queue for the R8 consumer-rules fix. Bump the package and native version values together.
4. Run `yarn install`, `yarn gates`, a clean packed-artifact import, and a Capacitor 9 Android release consumer build with R8. Check iOS on a supported macOS host before claiming iOS verification. Inspect the tarball against the published release and sweep it for secrets. Commit and push before publishing; verify the npm registry afterward.

## Security and compatibility

Secure storage data must survive an upgrade. Do not change a shipped identifier or weaken encryption, native keep rules, lint, or type checks. TypeScript 7 remains blocked while typescript-eslint's peer range excludes it and the Capacitor CLI requires the removed TypeScript JavaScript API. Recheck both conditions on each dependency pass; a replacement lint system must provide equal or stronger rule coverage before removing typescript-eslint.

## Recovery and acceptance

If a gate fails, fix forward on supported APIs. Do not publish a tarball that fails the release gate. If a published release is found broken, deprecate that exact version and publish a corrected successor; never unpublish or force-push. Acceptance requires the six public entries to resolve, Capacitor 8 behavior to remain supported if the peer range retains it, Capacitor 9 Android release behavior to work with R8, the iOS verification status to be stated honestly, and npm/docs versions to match.
