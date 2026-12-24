# strata-storage — Reported Issues (open queue)

The ONE place consumers/agents report strata-storage issues for the owner to fix HERE (in this package).
**Open entries only** — each one a `### ISSUE-NN — <title>` section with full detail (symptom, verbatim
errors, repro, affected version, root cause if diagnosed, reporter project + date). On fixing: MOVE the
entry to `docs/RESOLVED-ISSUES.md` (add resolution date + the fixing npm version) and mirror any
consumer-relevant guidance into the docs. External reporters may also use GitHub Issues; entries here are
the authoritative fix queue. Fleet rule: `~/.claude/rules/project-issue-reporting.md` (owner machines).

🔴 **The next issue is `ISSUE-33`.** Numbers are never reused, even after an entry is archived — the next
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

### ISSUE-26 — /about shows a different header menu, and the brand files have no public download

**Status:** OPEN · **Reported:** 2026-11-27 from the product PDF series (point-of-view batches 2–11) · **Affects:** `strata-storage-website` (`/about` header), the brand kit

**Symptom.** `https://stratastorage.aoneahsan.com/about` shows a different header menu from the home page. The brand files have no public download, so a writer or partner can't get the mark.

**Suggested fix.** Use the shared header on `/about`; publish a brand download (SVG and PNG lockups) on the website or the docs.

### ISSUE-24 — The brand kit README still calls older marks live

**Status:** OPEN · **Reported:** 2026-11-27 from the product PDF series · **Affects:** `brand-kit/README.md`

**Symptom.** The kit README still lists older marks as the ones in use; they were replaced on 10 Nov (favicon, docs logo) and by 16 Nov (package README).

**Suggested fix.** Update the "live marks" list in the kit README to what ships now.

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

### ISSUE-17 — the docs site uses blue `#2563eb`, not the website's Signal Coral
- **Found:** 2026-11-03. The entry's three README and record points were corrected in 5.0.0; this one is left.
- **Fix:** theme the docs site from the website tokens. **Priority:** low.

### ISSUE-18 — the website writes around Strata and states sessionStorage history wrongly
- **Found:** 2026-11-03, while capturing the LinkedIn cards (live stratastorage.aoneahsan.com).
- **What:** (1) `strata-storage-website/src/stores/theme-store.ts:101` persists `strata-storage-theme` straight to localStorage
  on every visit, outside Strata (the site's own rule is that nothing else touches storage); (2) the home migration
  section and the 3.0.0 changelog say sessionStorage keys used `strata:` since 3.0, true only from 3.1.0 (ISSUE-13);
  (3) `public/favicon.svg` and `public/strata-logo.svg` are the old indigo mark; (4) the site's "Not the right tool
  when" list has 3 items, the README 4.
- **Fix:** route the theme store through Strata (or remove it), correct the two texts, replace the old marks, align the
  list. **Priority:** medium (1), low (2)–(4).

