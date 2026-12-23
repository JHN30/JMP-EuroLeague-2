# Feature: Live API and streams

**From build-plan:** feature 42d
**Build attempt:** 1
**Status:** verified
**Branch:** feature/live-api-and-streams
**Integration branch:** live

## Goal

Give visible cards and open games one shared, demand-driven source of current scores and detailed updates.

## In scope

Serve shared summaries, freshness/status, game snapshots and per-game Server-Sent Events under `/api/live`. Keep the existing redirect and readiness contracts working during development. Validate game selections against eligible fixtures, bound requests and slow clients, support reconnect snapshots and revision checks, bypass caches, and keep health probes passive.

## Out of scope

Production cutover, external service changes, changes to warehouse data, running the demo and fan-facing page changes.

## Build loop

Continuous through 42e on live from 1c9e755. Verify each step locally. Never merge this branch into master.

## Build steps

- [x] 1. Resolve current fixtures and coordinate demand. Done when idle, early, stale, final and concurrent selections behave correctly offline.
- [x] 2. Expose uncached, bounded JSON and event routes. Done when loopback tests prove passive status, input limits, reconnect snapshots, revisions and disconnection cleanup.

## Files / areas

Backend live service, API routes, Express registration and local live check scripts.

## Data / contracts

Use current EuroLeague app_games and the temporary live schema. GET /api/live/games?season=YYYY&games=1,2 returns summaries. /games/:season/:game and its /events stream expose full snapshots. /collection is passive. Timers run only for active viewers and their grace period.

## Testing

Run npm run build and from backend run node --import tsx for each scripts/check-live-*.ts including loopback HTTP with simulated feeds. Use local deterministic inputs. No requests to EuroLeague or Neon.

## Notes for the AI

Preserve the redirect, both existing readiness contracts and the 42a timing rules. Do not expose secrets or raw errors. No deployment or production migrations.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2119,"specSha256":"01b8277790fd7cdf30858d944afde82f7aa8d7fa5a3970b122e4b72aff625e11","branch":"refs/heads/feature/live-api-and-streams","head":"71196e3dd7b7990f8e19e10c0d3a55d44dc433d7","baseRef":"refs/heads/live","baseCommit":"80b880a4f0484a3e957e5a8abd2f595d575c1c30","sourceTree":"2edaae3d5eea3804e95fd7561c31c9ce83b0d29d","absentOptional":[]} -->

## Findings

### 42d/F-19 [P1] closed - Live streams end early for a final confirmed just before the six-hour limit

**File:** backend/src/live/hub.ts:126-130,180-182
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** With a confirmed final at tip-off plus 5 hours 59 minutes, the 42a rule in check-live-foundations.ts:85 allows nine more minutes of corrections at the six-hour mark. An offline LiveHub probe returned done=true to both the existing listener and a reconnect at that mark. The hub drops demand and the event route closes the stream. The read path checks fixtures without the known final timestamp and the publish path always applies the six-hour limit.
**Suggested fix:** Use the known final deadline for both selection and publication. Keep the six-hour cutoff for games without a final. Preserve recovery and revalidation of previously stored finals. Test an active stream and a reconnect at six hours, then at the end of the ten-minute correction window.
**Resolution:** Independent review of 71196e3 verified that selection and publication use the same correction deadline. A fake-clock probe with LiveHub, LiveSession, Collector and in-memory storage confirmed a final at 5h59 remained open at 6h on reconnect and restart. Both runs made five Header reads in all and went idle at 6h09.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 71196e3dd7b7990f8e19e10c0d3a55d44dc433d7
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** 01b8277790fd7cdf30858d944afde82f7aa8d7fa5a3970b122e4b72aff625e11
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-23T01:06:06.359Z
**Workflow:** continuous
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T01:07:44.118Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git status --short --branch --untracked-files=all`, `git rev-parse HEAD`, `git merge-base master HEAD`, `Get-FileHash blueprint/context/current-feature.md` and `git diff --check master..HEAD` passed.
- In backend, `npm run build -- --noEmit` and `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --target es2022 --module node16 --strict --skipLibCheck --types node scripts/check-live-foundations.ts scripts/check-live-collector.ts scripts/check-live-storage.ts scripts/check-live-api.ts` passed.
- In backend, `node --import tsx scripts/check-live-foundations.ts`, `node --import tsx scripts/check-live-collector.ts`, `node --import tsx scripts/check-live-storage.ts` (offline only) and `node --import tsx scripts/check-live-api.ts` passed.
- An additional inline `node --import tsx` exercise with an in-memory pool and simulated feed passed for continuous ownership and restart.

## Evidence

- Reviewed the complete master merge-base delta for 42a through 42d, excluding review evidence and generated outputs. Checked plans, fixtures, feed validation, scheduling, SQL migrations, parameterized storage, ownership, routes, server registration and scripts. Existing redirect and readiness routes precede the new router.
- Loopback tests verified passive status, rejected selections, shared demand, stale scores, no-store responses, revisions, reconnect snapshots, slow client handling and disconnect grace. No focused or placeholder tests found.
- The additional probe exercised LiveHub, LiveSession, Collector and the storage conversion path. A final confirmed one minute before six hours remained open at six hours on both runs. Header was read at confirmation and four further times, two minutes apart. The listener ended and the session became idle at the ten-minute deadline.

## Findings

- F-19 closed. No new findings.

## Remaining risk

- The PostgreSQL portion of `node --import tsx scripts/check-live-storage.ts` was unavailable under the offline review boundary. Actual migrations and locking were not exercised. No external feed, hosted stream or browser verification was performed.
- The output-writing root `npm run build` was outside the evidence-only review. No dedicated security or performance command is configured.
