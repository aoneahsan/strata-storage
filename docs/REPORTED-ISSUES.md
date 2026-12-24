# strata-storage — Reported Issues (open queue)

The ONE place consumers/agents report strata-storage issues for the owner to fix HERE (in this package).
**Open entries only** — each one a `### ISSUE-NN — <title>` section with full detail (symptom, verbatim
errors, repro, affected version, root cause if diagnosed, reporter project + date). On fixing: MOVE the
entry to `docs/RESOLVED-ISSUES.md` (add resolution date + the fixing npm version) and mirror any
consumer-relevant guidance into the docs. External reporters may also use GitHub Issues; entries here are
the authoritative fix queue. Fleet rule: `~/.claude/rules/project-issue-reporting.md` (owner machines).

🔴 **The next issue is `ISSUE-34`.** Numbers are never reused, even after an entry is archived — the next
id is one past the highest that has ever existed in either file. `ISSUE-09` was briefly assigned twice
(2026-08-25 LabFlow/ClearHire and 2026-09-01 Trizlink); the later filing was renumbered to `ISSUE-10`
when both were resolved.

---

## Open

### ISSUE-32 — every encrypted write leaves a derived key in memory

**Status:** OPEN, fixed on `main`, waiting for the next release · **Found:** 2026-12-24 in the product audit (F-SEC-011) · **Affects:** 5.0.0 and earlier, `src/features/encryption.ts`

Both key caches are keyed by salt, and every write makes a new salt. A page that writes 1,000 encrypted values keeps 1,000 keys
until it closes. Nothing is exposed; it is memory only. Reading the same record again does use the cache.

**Fix:** keep the newest 100 keys per cache.

### ISSUE-33 — six options are accepted and never read

**Status:** OPEN, marked deprecated on `main`, waiting for the next release; removal belongs to the next major version ·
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
