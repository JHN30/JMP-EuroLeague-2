# Feature: Shared client and viewer demand

**From build-plan:** feature 42e
**Build attempt:** 1
**Status:** verified
**Branch:** feature/shared-client-and-viewer-demand
**Integration branch:** live

## Goal

Share score requests and one open-game connection across page components, preserving confirmed scores during delays.

## In scope

Use one shared TanStack Query for relevant scores and one detailed stream for the open game. Handle visibility, stale data, abandoned tabs, reconnects, game changes and rapid navigation. Preserve the last trustworthy score with a delay notice. Confirm that old responses cannot replace newer data.

## Out of scope

Production cutover, external service changes, changes to warehouse data, running the demo and fan-facing page changes.

## Build loop

Continuous through 42e on live from 1c9e755. Verify each step locally. Never merge this branch into master.

## Build steps

- [x] 1. Combine visible score subscribers in one TanStack query. Done when changing visibility, selection and response order cannot leak demand or overwrite newer scores.
- [x] 2. Connect the open-game stream and React hooks. Done when rapid navigation, disconnects, stale data, revision gaps, reconnection and cleanup pass deterministic checks.

## Files / areas

frontend/src/live, the shared API address helper and frontend/scripts/check-live-client.mjs. No mounted page or design changes.

## Data / contracts

Consume 42d summary and event routes with canonical EYYYY:game keys. Scope requests to active subscribers. The last reliable score carries an explicit delay notice while updates are missing.

## Testing

Run npm run build and node frontend/scripts/check-live-client.mjs, targeted frontend ESLint and backend scripts/check-live-*.ts with node --import tsx. Use local deterministic inputs. No requests to EuroLeague or Neon.

## Notes for the AI

Preserve the redirect, both existing readiness contracts and the 42a timing rules. Do not expose secrets or raw errors. No deployment or production migrations.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2082,"specSha256":"0b1d28193d376d97dc658bf7443478385b19293f94d111c2d0c35a98abca8d34","branch":"refs/heads/feature/shared-client-and-viewer-demand","head":"4441bfdc4a55c4ade7affba9b95d063945790da4","baseRef":"refs/heads/live","baseCommit":"bfdb24047f4d810377a65528ec00a71a19b4ae81","sourceTree":"36531b3bcd53628fe6c39a0a3465db495c7da69c","absentOptional":[]} -->

## Findings

### 42e/F-19 [P1] closed - An undated restored score can replace a newer confirmed score

**File:** frontend/src/live/client.js:34-35
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** The timestamp comparison runs only when both views have validAt. A restored Header can have a score with null validAt before a successful refresh (backend/src/live/storage/postgres.ts and backend/src/live/hub.ts:27). In a local stream replay, hiding and showing the page then receiving a delayed snapshot with null validAt replaced a confirmed 45-40 with 29-23 and lost the timestamp. This violates the 42e requirement to preserve the last trustworthy score.
**Suggested fix:** Preserve a timestamped score and its observation time when the incoming Header has unknown freshness. Mark it delayed. Allow the first restored value when no confirmed score exists and accept newer confirmed corrections even when points decrease. Exercise missing timestamps on reconnect and score polling.
**Resolution:** Independent review of 410047a confirmed score and stream simulations retain the score and timestamp through an undated restore, flag the delay and accept newer downward corrections. Re-entry also recovers stored final detail.

### 42e/F-20 [P2] closed - The shared client retains every detailed snapshot after navigation

**File:** frontend/src/live/client.js:10,16,81-82
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: performance, tests)
**Why it matters:** The application keeps a single QueryClient. The separate values map keeps all game data and source histories for its lifetime. Unsubscribing only marks a view delayed or leaves finished views untouched. A local probe opened and left ten games and all ten play-by-play arrays remained accessible even after clearing the query cache.
**Suggested fix:** Drop the detailed data and sources when the last full subscriber for a game leaves. Keep the lightweight score, time and status needed by cards and passive viewers. Check cleanup for both active and finished games.
**Resolution:** Independent review of 410047a verified that ten active or finished games retained only summaries after the last full subscriber left. A second subscriber kept detail until leaving. Reopening the stored final restored its plays.

### 42e/F-21 [P1] closed - Reopening a stored final loses all detail after leaving the game

**File:** frontend/src/live/client.js:34-37,87-88 and frontend/src/live/stream.js:42-44
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** After viewing a dated final, leaving clears detail. An archived game from backend/src/live/hub.ts:116-119,166 can return the same final score with null validAt and full data. The client rejects that entire snapshot and the stream closes because done is true. An offline replay of a 70-65 final returned one play before leaving and undefined data on re-entry, without a delay notice or a chance for another update.
**Suggested fix:** Separate Header freshness from detailed snapshot handling. Keep the confirmed score and time while restoring compatible final detail and completion state. Avoid replacing newer live detail with stale data. Test leaving and reopening a dated final with an undated archived snapshot, alongside the score rollback and cleanup checks.
**Resolution:** Independent review of 4441bfd replayed archived LiveHub snapshots after leaving a dated final. All three plays returned, the confirmed score and timestamp survived, and the stream closed. A conflicting Header was omitted with a delay notice. The reconnect regression in F-22 also passed re-review.

### 42e/F-22 [P1] closed - Reconnecting to an older snapshot replaces newer play history

**File:** frontend/src/live/client.js:40-54
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** When the Header is older, the new merge keeps the score but takes the incoming detail and source timestamps wholesale. An offline replay with two LiveHub instances and simulated sessions switched a still-subscribed viewer from an active snapshot at 20:00:15 with two plays to a standby snapshot at 19:58:45 with one play. The client kept 45-37 but lost the second play and regressed the play validity time. The earlier delay-only branch retained both plays. This violates the 42e ordering contract.
**Suggested fix:** Preserve already confirmed detail and matching source metadata when the same source regresses on reconnect. Allow missing detail to be filled on final re-entry and newer corrections to remove plays. Cover an older standby snapshot during a visibility cycle with a full subscriber still attached, followed by a newer valid correction.
**Resolution:** Independent review of 4441bfd replayed active and standby LiveHub snapshots across a visibility cycle. The client retained both plays, their observation time and the 45-37 score through a 90-second regression, then accepted a newer 44-37 correction with one play. The client script also confirmed that a newer Header cannot displace confirmed plays with undated ones.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 4441bfdc4a55c4ade7affba9b95d063945790da4
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** 0b1d28193d376d97dc658bf7443478385b19293f94d111c2d0c35a98abca8d34
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-23T01:22:54.453Z
**Workflow:** continuous
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T01:24:36.473Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git diff --check master...HEAD`, target, base, raw spec hash and working tree checks passed.
- `node frontend/scripts/check-live-client.mjs` passed.
- From frontend, `node node_modules/eslint/bin/eslint.js src/live/client.js src/live/scores.js src/live/stream.js src/live/useLive.js src/lib/apiClient.js scripts/check-live-client.mjs` passed.
- From backend, `./node_modules/.bin/tsc.cmd --noEmit` passed.
- From backend, `node --import tsx` with each of `scripts/check-live-foundations.ts`, `scripts/check-live-collector.ts`, `scripts/check-live-storage.ts` (offline portion) and `scripts/check-live-api.ts` passed.
- From backend, an in-memory `node --import tsx -` replay connecting LiveHub snapshots to the shared client passed.

## Evidence

- Reviewed the full master merge-base delta including plans and history, live migrations and storage, collector and timing, Express route wiring, the shared API address, score and stream subscriptions, hooks and focused checks. Excluded review records, dependencies and build output.
- Checked trusted fixture selection, source validation, parameterized storage, lease ownership, no-store responses, bounded demand, SSE disconnects, cache cancellation and the existing redirect and readiness routes. No focused or placeholder tests found.
- A 90-second older standby snapshot preserved 45-37, both plays and the latest play timestamp. A later 44-37 correction removed a play. Reopening a stored final recovered three plays and preserved the dated score while suppressing a conflicting Header.

## Findings

- F-21 and F-22 closed. F-19 and F-20 remained closed. No new findings.

## Remaining risk

- The database portion of `node --import tsx scripts/check-live-storage.ts` was unavailable in this offline review. Real migration execution and locking were outside scope.
- `npm run build` was unavailable under the evidence-only write boundary. No browser, live upstream or hosted streaming checks ran. The new React hooks are unmounted in 42e.
