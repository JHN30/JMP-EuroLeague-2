# Feature: Temporary storage and recovery

**From build-plan:** feature 42c
**Build attempt:** 1
**Status:** verified
**Branch:** feature/temporary-storage-and-recovery
**Integration branch:** live

## Goal

Recover live data when viewers return and keep writes confined to the temporary live schema.

## In scope

Review the demo's existing PostgreSQL `live` schema and migration history before reuse. Keep scores in memory where possible. Save changed detailed data, recover after restarts on renewed demand and retain collected results for seven days. Limit writes, cleanup and lease activity to active work. Protect against overlapping collectors during deploys without shutting down the main site on live failures.

## Out of scope

Production cutover, external service changes, changes to warehouse data, running the demo and fan-facing page changes.

## Build loop

Continuous through 42e on live from 1c9e755. Verify each step locally. Never merge this branch into master.

## Build steps

- [x] 1. Reuse the five historical migrations and model conversions. Done when examples round-trip with corrected and missing data, and clear the malformed-play test gap while checking stored play fidelity.
- [x] 2. Add conditional ownership, transactional diffs, seven-day cleanup and demand-bound recovery. Done when independent local PostgreSQL checks prove restart, idle, overlap, isolation and failure behavior.

## Files / areas

backend/src/live/storage, backend/drizzle/live, collector integration, backend/scripts/check-live-storage.ts and focused collector regression.

## Data / contracts

Preserve live table keys and the demo's single 30-second lease with 10-second renewals only during demand. Check ownership inside write transactions. Header-only viewing must not overwrite detailed data. Restore complete rows before detailed writes. Avoid re-polling an already finished game. Keep historical reads independent of collection and prevent idle renewals. Isolate unavailable storage from the main site. No changes to configured databases or automatic migration at startup.

## Testing

Run npm run build and from backend, node --import tsx for each scripts/check-live-*.ts plus isolated scratch PostgreSQL tests. Use local deterministic inputs. No requests to EuroLeague or Neon.

## Notes for the AI

Preserve the redirect, both existing readiness contracts and the 42a timing rules. Do not expose secrets or raw errors. No deployment or production migrations.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2518,"specSha256":"f741d1fc01d872629509805c40d84e0c96716436c37ee35f45e6e41f69bf82a3","branch":"refs/heads/feature/temporary-storage-and-recovery","head":"1195a1223f8229288f38a4ea028ecd3f43e54545","baseRef":"refs/heads/live","baseCommit":"e59d8a67e1577a8da087a8f4706747c2a1920157","sourceTree":"c483c3a2927d90627a3bf62f2b1b96fb3195cbf1","absentOptional":[]} -->

## Findings

### 42c/F-24 [P3] closed - The malformed play regression fails on a missing quarter before it reaches the bad row

**File:** backend/scripts/check-live-collector.ts:184-188
**Found:** 2026-12-23 by /audit independent (scope: current, lens: tests)
**Why it matters:** The prior observation includes FirstQuarter. The next payload omits it, so adapters.ts:167 rejects that payload before seeing ThirdQuarter. The test would still pass if the row identity guard disappeared.
**Suggested fix:** Preserve the prior FirstQuarter in the malformed payload or use an isolated Q3-only game. A separate Q3-only probe passed during review.
**Resolution:** Independent review of 984a1f3 confirmed that FirstQuarter is now present, so the empty ThirdQuarter row reaches the play identity guard. The collector exercise passed with the prior data and validity timestamp intact.

### 42c/F-25 [P1] closed - A finished game resumes polling when another game remains active

**File:** backend/src/live/storage/session.ts:128-142
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, performance, tests)
**Why it matters:** Two score cards stayed visible. Game 66 reported a final while 67 remained live. At 600 seconds the session discarded 66 and its only final timestamp. At 601 seconds it fetched Header for 66 again and restarted the correction window. Score-only games have no saved row to recover that timestamp. Recreating the collector at lease acquisition can also lose these finals.
**Suggested fix:** Keep the first confirmed final across game eviction and lease changes in the session, respecting withdrawals and expiring old entries. Test two simultaneous games past the hard stop and an idle reacquisition.
**Resolution:** Independent review of 5fa3cc9 confirmed a single Header call for game 66 with 67 still live, through eviction at 600 seconds, another tick and idle reacquisition. The session retains confirmed finals.

### 42c/F-26 [P1] closed - A storage error clears the upstream halt

**File:** backend/src/live/storage/session.ts:106-113,156-169
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, performance, tests)
**Why it matters:** A fake BoxScore returned 429 after a valid Header. A failed save replaced halted with unavailable. On the next tick the session created a new collector and requested all seven sources one second later. A release failure can also clear the halt.
**Suggested fix:** Keep the 403/429 stop independent of database status. Check the stopped collector before reacquisition and test both save and release errors after a block.
**Resolution:** Independent review of 5fa3cc9 simulated a 429 alongside a failed save and separately a failed release. Both sessions stayed halted with zero further requests on the next tick.

### 42c/F-27 [P1] closed - Detail corrections can be discarded before idle release

**File:** backend/src/live/storage/session.ts:154-165
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** A PlaybyPlay correction requested at 59 seconds of grace completed at 60.001 seconds. The in-memory play changed, but the post-poll coverage check skipped saving it and released ownership. The next session recovers the older play. A downgrade to score only has the same risk.
**Suggested fix:** Track detail work admitted during the pass and flush its changed observations under the lease before release or downgrade. Keep score-only work from overwriting details. Exercise a delayed correction across grace expiry.
**Resolution:** Independent review of 5fa3cc9 confirmed that a play removed by a response crossing 59 to 60.001 seconds of grace triggered the expected delete before idle release.

### 42c/F-28 [P1] closed - A withdrawn final returns after idle and prevents overtime collection

**File:** backend/src/live/storage/session.ts:145,165,172-173
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** A full viewer saw a non-tied final at 40:00. A score-only viewer then saw a live OT Header at +120 seconds. The collector cleared finalAt in memory but skipped saving the withdrawal, leaving final_since set in storage. After idle at +180 seconds a full viewer returned at +601 seconds. Restore reused the withdrawn final, so the session stayed idle without requesting any live data.
**Suggested fix:** On confirmed withdrawal, clear the stored final and reconcile the Header and lifecycle under the lease while preserving detail rows. Cover both a downgrade and score-only recovery of a previously stored final. Verify a fresh viewer still receives OT after the old stop.
**Resolution:** Independent review of 445788a confirmed that both a downgrade and a score-only restart cleared final_since, preserved the play and allowed a new session to resume at +601 seconds. F-30 also passed. F-31 tracks a different owner retaining an obsolete final in memory.

### 42c/F-29 [P1] closed - Reacquiring the lease drops the final correction interval

**File:** backend/src/live/storage/session.ts:64,133-135,145
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: performance, tests)
**Why it matters:** A score viewer left when Header confirmed a final. Grace expired normally at +60 seconds. On rejoining at +61 seconds the same session requested Header again because the new collector remembered the final but lost its next check time. The build plan limits each source to one poll per two minutes during corrections.
**Suggested fix:** Retain per-source correction deadlines for known finals across idle release and game eviction. Preserve the last score for the returning viewer during the wait. Test a rejoin at +61 seconds and the first permitted refresh at +120 seconds.
**Resolution:** Independent review of 445788a verified the same score session retained its score and waited from 0 until +120 seconds through a +61 second rejoin. A fresh score-to-full upgrade at +62 also waited until +120 for stored plays. F-32 tracks a later unchanged poll across processes.

### 42c/F-30 [P1] closed - A returning score viewer overwrites another collector's corrected play

**File:** backend/src/live/storage/session.ts:148-160,186-198
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** In a two-session offline run, A saved a play at 0 and released at +60. B corrected its description at +61 and released at +121. Only the play row changed, so games.updated_at stayed unchanged. When A returned score-only at +122 it fetched Header alone but upserted the original play. The cached whole game wins over newly restored details even when another owner committed a newer correction.
**Suggested fix:** Use the restored detail rows as authoritative on reacquisition. Carry forward the current Header and necessary polling deadlines separately. Cover a play-only update and removal across successive owners with a returning score viewer and a full viewer whose detail feed fails.
**Resolution:** Independent review of 445788a confirmed a correction from owner B persisted on A's score-only return at +122 seconds. A deleted play also stayed deleted on full return with a failed play feed.

### 42c/F-31 [P1] closed - A former owner ignores overtime confirmed by the next owner

**File:** backend/src/live/storage/session.ts:130-148 and backend/src/live/collector.ts:82-87
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** An offline two-session probe let A save a final at 0 and release at +60 seconds. B received a live OT Header at +120 and released at +180. The saved final_since was null. At +601, full demand returned to A. Its stale cached final ruled the game out before restore. A stayed idle with phase final and made no requests, losing the active overtime.
**Suggested fix:** Revalidate the stored lifecycle on renewed demand for a previously persisted game before allowing a prior owner's cached final to block it. Account for the old collector's own fixture too. Avoid repeated checks for an unchanged hard stop under continuous demand. Cover A returning after B withdrew its final.
**Resolution:** Independent review of 1195a12 verified that the former owner rechecks the saved lifecycle before its cached final can block demand. In an offline two-owner replay, A resumed at +601 after B withdrew the final at +120, both directly and after standby on either side of the withdrawal. With the final unchanged, A stayed idle with no further reads at +602 and +603.

### 42c/F-32 [P1] closed - Unchanged final polls lose their correction deadline across owners

**File:** backend/src/live/storage/session.ts:151-157 and backend/src/live/storage/postgres.ts:93-99
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: performance, tests)
**Why it matters:** A full viewer's Header and PlaybyPlay were polled at 0 and +120 seconds with unchanged final data. A released at +180. A fresh B immediately polled both again at +181, just 61 seconds later. The last changed games row still points at 0. Its updated_at cannot establish the last poll time, so the two-minute limit fails after the first unchanged correction.
**Suggested fix:** Carry the next permitted correction time across handoff independently of payload changes, or apply a conservative restart delay when no reliable deadline is available. Keep missing details eligible for immediate upgrade. Cover this timeline through at least the second correction interval.
**Resolution:** Independent review of e09ef7e confirmed that migration 0005 and the parent row round trip preserve per-source deadlines. An offline two-owner probe polled Header and plays at 0 and +120, skipped +181 after handoff and resumed at +240.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 1195a1223f8229288f38a4ea028ecd3f43e54545
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** f741d1fc01d872629509805c40d84e0c96716436c37ee35f45e6e41f69bf82a3
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-23T00:55:21.949Z
**Workflow:** continuous
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T00:56:59.554Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git status --short --branch -uall`, `git rev-parse HEAD`, `git merge-base master HEAD`, `Get-FileHash blueprint/context/current-feature.md` and `git diff --check master..HEAD` excluding the evidence files passed.
- In backend, `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --target es2022 --module node16 --strict --skipLibCheck --types node scripts/check-live-foundations.ts scripts/check-live-collector.ts scripts/check-live-storage.ts` passed.
- In backend, `node --import tsx scripts/check-live-foundations.ts`, `node --import tsx scripts/check-live-collector.ts` and the offline portion of `node --import tsx scripts/check-live-storage.ts` passed.
- Four in-memory two-owner replays with `node --import tsx` passed.

## Evidence

- Reviewed the complete master merge-base delta through 1195a12 including the live backend, all six live migrations and journal, three scripts, plans, overview, spec and 42a and 42b history. Excluded the review and findings files and generated dependencies.
- Checked fixture eligibility, source validation, demand limits, concurrency, halt behavior, parameterized live-only writes, lease checks, row restoration, correction deadlines and retention. No focused or skipped test markers found.
- A saved a final at 0 and released at +60. B withdrew it at +120 and released at +180. A requested Header at +601 with a cleared final timestamp, including after standby at +62 and +121. The unchanged-final controls stayed idle without further reads on subsequent ticks.

## Findings

- Closed F-31. No new findings or remaining open or fixed P0 or P1 entries.

## Remaining risk

- Offline review only. The PostgreSQL portion of `node --import tsx scripts/check-live-storage.ts` was unavailable under the no-database review boundary. In-memory probes cannot verify PostgreSQL locking or real migration execution.
- The output-writing root `npm run build` was outside this evidence-only review. Strict no-emit checks covered the backend and all three scripts. No dedicated security or performance command is configured. No browser or external service was used.
