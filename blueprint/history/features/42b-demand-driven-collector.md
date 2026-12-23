# Feature: Demand-driven collector

**From build-plan:** feature 42b
**Build attempt:** 1
**Status:** verified
**Branch:** feature/demand-driven-collector
**Integration branch:** live

## Goal

Use a shared demand-filtered polling engine with a trusted fixture list and an injectable clock and transport.

## In scope

Adapt the demo's schedule discovery, seven feed adapters and shared scheduler. Use known fixtures to avoid idle upstream work. Reconcile changed tip-offs when relevant, handle missing data, breaks, overtime and corrections, and test entering midgame. Preserve concurrency limits, backoff and the stop on 403/429.

## Out of scope

Production cutover, external service changes, changes to warehouse data, running the demo and fan-facing page changes.

## Build loop

Continuous through 42e on live from 1c9e755. Verify each step locally. Never merge this branch into master.

## Build steps

- [x] 1. Adapt all seven sources and retain valid observations. Done when malformed responses preserve prior data, late joins and corrections work and uncertain breaks are not final.
- [x] 2. Reconcile trusted schedules and schedule polls by viewer demand. Done when the offline exercise verifies rescheduling, cancellation, concurrency, cooldown, idle behavior and global 403/429 halt.

## Files / areas

backend/src/live and backend/scripts/check-live-collector.ts. Use the sibling demo's typed models, adapters and scheduling evidence.

## Data / contracts

Accept canonical eligible EuroLeague fixtures only. Use the demo's fixed HTTPS origins. A score card requests Header alone. Full views share the seven sources, cadence and backoff. Recheck eligibility before queued work. The runner supplies changing demand. No background loop at import.

## Testing

Run npm run build and from backend, node --import tsx scripts/check-live-foundations.ts and node --import tsx scripts/check-live-collector.ts. Use local deterministic inputs. No requests to EuroLeague or Neon.

## Notes for the AI

Preserve the redirect, both existing readiness contracts and the 42a timing rules. Do not expose secrets or raw errors. No deployment or production migrations.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2208,"specSha256":"dd8ff29477e3770b63c4465b9a7abe824598af2a08c75bcbb10bd3819efc6c47","branch":"refs/heads/feature/demand-driven-collector","head":"eefc458428d00d3ce31325b090e8d610a033bcb5","baseRef":"refs/heads/live","baseCommit":"1c9e755643d3ccc9726dbea333511c350b318e8a","sourceTree":"dd62dfda169134060cfb712fd0fbfc9ac5f5152f","absentOptional":[]} -->

## Findings

### 42b/F-19 [P1] closed - Malformed feed values overwrite valid scores and histories

**File:** backend/src/live/adapters.ts:13,74,200
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** Offline observation of a valid 50-45 Header followed by the same Header with a boolean false ScoreA yielded 0-45 and status ok. Evolution accepted PointsList containing a string, discarded both prior score series and reported success. The empty-object checks miss malformed values within a valid envelope.
**Suggested fix:** Narrow score fields to valid numbers or numeric strings and check nested series before replacement. Exercise both cases after a successful observation and verify the prior data and validAt survive.
**Resolution:** Independent review of cbdfafd confirmed the new Header and Evolution guards. The regression exercise retained the last score, series and validity times after malformed values.

### 42b/F-20 [P1] closed - A late join can invent a score from a partial timeline

**File:** backend/src/live/adapters.ts:55
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** With only ThirdQuarter present, the normalized first observed basket at play 42 without a reported score became 2-0. Starting from zero hides missing periods and creates a false score for midgame arrivals.
**Suggested fix:** Keep missing scores null until a reliable baseline is available, then resume deriving scores from that baseline. Cover a partial timeline with a missing score, a reported score and a subsequent basket.
**Resolution:** Independent review of eefc458 verified that a third-quarter join and a gap after Q1 both leave the first unreported basket unscored. A reported 52-40 restores the baseline for the next basket at 54-40.

### 42b/F-21 [P1] closed - A retracted final still stops polling during overtime

**File:** backend/src/live/collector.ts:163
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, performance, tests)
**Why it matters:** In an offline score-only run, a non-tied final at 40:00 followed two minutes later by a live OT Header at 42:00 restored the in-progress phase but retained the final timestamp. Even with continuous demand, coverage switched off ten minutes after the withdrawn final. This loses active play and the actual final.
**Suggested fix:** Clear the withdrawn final and resume normal intervals when valid evidence reopens a game. Preserve the original timestamp for ordinary final score corrections. Test both with a fake clock.
**Resolution:** Independent review of cbdfafd confirmed a valid reopening Header clears the final. The fake-clock exercise verified the 15-second cadence, retention of the first timestamp for score corrections and continued polling through the original stop.

### 42b/F-22 [P1] closed - Malformed details replace valid events and statistics

**File:** backend/src/live/adapters.ts:156,185,218,229
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** After a successful observation, ThirdQuarter containing an empty object replaced a scored play with a blank event. Rows containing an empty object replaced a valid shot. Comparison with a null maxLeadA and ShootingGraphic with an object for FastbreakPointsA each replaced valid statistics with zeroes. All four responses advanced validAt and reported ok.
**Suggested fix:** Validate required row identities and numeric values before replacing each source. Keep valid empty arrays for corrections. Exercise malformed nested fields following valid observations and verify retention of data and validAt.
**Resolution:** Independent review of eefc458 verified numeric and identity guards. The offline exercise preserved validAt and prior statistics. Separate probes with a scored Q3 play and a populated shot list confirmed that an empty object in either list preserves the prior data and validAt.

### 42b/F-23 [P1] closed - A partial schedule refresh reactivates postponed fixtures

**File:** backend/src/live/collector.ts:108
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, performance, tests)
**Why it matters:** With continuous score demand, a schedule postponing game 66 prevented polling. One hour later, a refresh containing only game 67 replaced the whole map. The collector immediately fetched Header for game 66 against its old warehouse start without evidence of rescheduling.
**Suggested fix:** Retain known postponements and changed times for omitted fixtures until a valid update for that game supersedes them. Exercise an unrelated partial refresh followed by explicit rescheduling.
**Resolution:** Independent review of eefc458 verified per-game schedule updates. The fake clock produced zero Header reads on postponement, zero after a game 67 update, then one on explicit rescheduling of game 66.


## Independent review

# Independent Review

**Status:** passed
**Target commit:** eefc458428d00d3ce31325b090e8d610a033bcb5
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** dd8ff29477e3770b63c4465b9a7abe824598af2a08c75bcbb10bd3819efc6c47
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-23T00:27:17.622Z
**Workflow:** continuous
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T00:29:40.185Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git status -suall`, `git rev-parse HEAD`, `git merge-base master HEAD`, `Get-FileHash blueprint/context/current-feature.md`, `git diff --check master..HEAD` passed.
- In backend, `node node_modules/typescript/bin/tsc --noEmit` passed. Script typechecking initially required --ignoreConfig. The corrected `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --target es2022 --module node16 --strict --skipLibCheck --types node scripts/check-live-foundations.ts scripts/check-live-collector.ts` passed.
- In backend, `node --import tsx scripts/check-live-foundations.ts` and `node --import tsx scripts/check-live-collector.ts` passed.
- Additional local `node --import tsx` probes for recorded inputs, malformed rows and mid-poll demand withdrawal passed.

## Evidence

- Reviewed all 14 changed files in the recorded range, including both scripts, all seven live modules, plans, spec, overview and 42a history. Excluded the evidence files and generated dependencies. No skipped or focused cases.
- Verified canonical fixture keys, fixed HTTPS targets, unavailable feed handling, demand grace, eligibility checks, concurrency limits, retry cadence and global halt on 403/429. Withdrawing demand left only the two already started requests.
- Seven adapters accepted all nonempty recorded payloads in the sibling demo's six offline recordings for E2026 games 66 and 86 through 90. Separate populated play and shot probes verified validity times and previous data after malformed rows.

## Findings

- Closed F-20, F-22 and F-23. F-24 is an open P3 regression test gap. No open or fixed P0 or P1 findings.

## Remaining risk

- Offline checks only. No live services, database or browser calls. The output-writing root build was outside this evidence-only review. Strict no-emit checks covered backend changes and both scripts. No dedicated security or performance command is configured.
