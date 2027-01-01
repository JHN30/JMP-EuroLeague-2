# Fix: Trim low-value Playwright tests

**Type:** Fix
**Status:** verified
**Branch:** fix/trim-low-value-playwright-tests

## The problem

The Playwright browser test suite in `frontend/e2e/` grew to 790 tests across 92
spec files (18,153 lines). A large share of the suite tests internal
implementation details (TanStack Query request waterfalls, abort signals,
`staleTime` timers, Vite dev-server module paths, monkey-patched `require.cache`
internals), dev-only or retired live features (`ReplayLab`, `GamePreview`,
`?native=1`), redundant multi-theme/viewport screenshot loops, CSS pixel and
contrast nitpicks, and duplicated historical-era sweeps. That slows down runs
and creates brittle maintenance overhead without protecting core user behavior.

## The fix

Cut irrelevant, redundant, dev-only, and implementation-detail Playwright tests
by more than 50% while preserving core coverage across every major page, API
validation and security boundary, statistical data-integrity rule, historical
competition format, and native live-game lifecycle:

- Delete 17 obsolete, redundant, or internal-detail spec files (`load-order`,
  `request-freshness`, `section-loading`, `response-cache-fill`, `home-router`,
  `detail-back-links`, `back-link-scroll`, `grouped-four-groups`,
  `standings-race-layout`, `quick-choices`, `game-flow-layout`,
  `game-shooting-layout`, `records-layout`, `tab-contrast`,
  `progressive-disclosure`, `compare-layout`, `profile-tabs`) and 2 support
  helpers that become unused (`support/contrast.js`,
  `support/direct-eight-seasons.js`).
- Trim 65 remaining spec files to keep high-signal functional, API-contract,
  data-integrity, historical-era, responsive (11 core routes at 320px), and
  native live-game tests, removing unused imports, helpers, and screenshot calls
  left behind by deleted cases.
- Update three pre-existing stale `Phase snapshot` assertions in
  `excluded-season.spec.js`, `grouped-pages.spec.js`, and
  `grouped-thirty-two.spec.js` to match the current `Group` and `Standing`
  labels rendered by `TeamPage.jsx`.
- Do not change application code under `frontend/src/` or `backend/src/`, and do
  not remove coverage for any major screen, security/validation contract,
  historical era (`E2000` through modern), or core live-game flow.

## Build steps

- [x] Remove the 17 obsolete/redundant spec files and the 2 unused helpers in
  `frontend/e2e/support/`. Done when none of the remaining specs import the
  deleted helpers.
- [x] Trim the 65 retained spec files across Live, API/infra/routing, historical
  eras, league/game pages, and team/player/compare/head-to-head pages, removing
  any newly unused imports, helpers, or screenshot calls. Done when the suite is
  cut by at least 50% (790 to 281 tests across 75 files), `npx eslint
  --max-warnings 0 e2e` passes in `frontend`, and `npx playwright test --list`
  parses all 75 files cleanly.
- [x] Verify the trimmed suite against the local database and confirm both apps
  still build cleanly. Done when `npm run build` succeeds and the local
  Playwright run passes with `/api/health` reporting `target: local`.

## Verify

- Confirm `/api/health` reports `"target":"local"` before any browser test run.
- From the repository root, run `npm run build`.
- From `frontend`, run `npx eslint --max-warnings 0 e2e` and
  `npx playwright test --list` (expect 281 tests in 75 files).
- From `frontend`, run `npm run test:browser` against the local backend and
  confirm all 281 tests pass.

## Results

- `/api/health` reported `{"status":"ok","target":"local"}`.
- `npm run build` passed (`tsc` and `vite build`).
- `npx eslint --max-warnings 0 e2e` passed with 0 errors and 0 warnings;
  `npx playwright test --list` reported 281 tests in 75 files (down from 790
  tests in 92 files, a 64.4% reduction).
- `npm run test:browser` passed 278 of 281 tests on the initial pass (5.2m); the
  3 failures were pre-existing stale `Phase snapshot` label assertions in
  `excluded-season.spec.js`, `grouped-pages.spec.js`, and
  `grouped-thirty-two.spec.js`. After aligning those 3 assertions with
  `TeamPage.jsx`, rerunning those 3 specs passed 9/9 tests (24.0s).


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4167,"specSha256":"69b7c6e86cd48e31ed665718fe05bd777e2c2b232e51c9f0de0248a8298d2e66","branch":"refs/heads/fix/trim-low-value-playwright-tests","head":"0591b69f0d3c24d0f330ad60de24949ba9eeca2b","baseRef":"refs/heads/live","baseCommit":"a7b82c5ca501d78decfde0264ee4bfa78f57051a","sourceTree":"b1c368a8fc89914a39fe8e4a1548797cb5942b7c","absentOptional":[]} -->

## Findings

### trim-low-value-playwright-tests.md/F-42 [P3] closed - The overtime test can check the selection before the rival finishes loading

**File:** frontend/e2e/player-shooting-games-layout.spec.js:487-490
**Found:** 2026-12-30 by /audit (scope: current, lens: tests)
**Why it matters:** After releasing P2, the test waits for the first empty court anywhere on the page. The player's own court already matches because he has no OT2 attempts. In a 390 px Chromium probe the first match was visible on the player's court while the rival response was still held. The test can clear OT2 before it checks the completed comparison. The actual selection survived loading in the separate probe.
**Suggested fix:** Scope the empty-state assertion to the second court before checking OT2 and clearing it. That court only shows the empty state after the rival's shots arrive.
**Resolution:** Rechecked during Batch 11. The shooting spec passes, but the OT2 assertion still uses the first empty court on the page after releasing P2. It can still match the player's own court before the other side has loaded. Closed at 0591b69 by /audit independent: the overtime test at former lines 455-495 was removed from frontend/e2e/player-shooting-games-layout.spec.js (now 376 lines), so the unscoped empty-court assertion no longer exists; the only remaining `No attempts match these filters.` check in frontend/e2e/team-shooting-games-layout.spec.js:305 is scoped to `side(page, "Opponents")`.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 0591b69f0d3c24d0f330ad60de24949ba9eeca2b
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** 69b7c6e86cd48e31ed665718fe05bd777e2c2b232e51c9f0de0248a8298d2e66
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** unknown (runtime did not expose exact model)
**Requested execution:** automatic
**Requested at:** 2027-01-01T19:06:45.379Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** unknown (runtime did not expose exact model)
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2027-01-01T19:11:35.848Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base master HEAD`, `git status --porcelain --untracked-files=all`, SHA-256 of `blueprint/context/current-feature.md`: pass (target `0591b69f0d3c24d0f330ad60de24949ba9eeca2b`, base `0b85fddda82381c688ad87af3559d3a86df85658`, spec hash matched, working tree clean apart from `blueprint/context/review.md`)
- `npm run build`: pass (`backend` `tsc` and `frontend` `vite build` exited 0)
- `cd frontend && npx eslint --max-warnings 0 e2e`: pass (0 errors, 0 warnings)
- `cd frontend && npx eslint --max-warnings 0 src`: pass (0 errors, 0 warnings)
- `cd frontend && npx playwright test --list`: pass (`Total: 281 tests in 75 files`)
- Static scans across `frontend/e2e/`: pass (0 `.only`/`.fixme`/unconditional `.skip`, 6 data-availability conditional `test.skip` guards, 0 empty or assertion-less spec files, 0 remaining `screenshot` calls, 0 broken imports to deleted `support/contrast.js` or `support/direct-eight-seasons.js`, 0 secrets or `.env` reads)

## Evidence

- `git diff --name-status live..HEAD` confirmed commit `0591b69` modified only `blueprint/context/current-feature.md` and `frontend/e2e/` (17 spec files and 2 support helpers deleted, 65 spec files trimmed; 85 files changed, 185 insertions, 9,226 deletions) with zero changes under `frontend/src/` or `backend/src/`.
- `frontend/src/teams/TeamPage.jsx:333-340` renders `Phase snapshot` with `Group` (`<ordinal> in Group <X>`) for grouped stages and `Standing` (`<ordinal>`) for ungrouped stages, matching the three updated assertions in `excluded-season.spec.js`, `grouped-pages.spec.js`, and `grouped-thirty-two.spec.js`.
- Core security, validation, caching, responsive, historical-era, and live-game specs remain in place (`api-security-headers.spec.js`, `api-response-cache.spec.js`, `api-season-identities.spec.js`, `api-season-stats.spec.js`, `consent.spec.js`, `team-club-details.spec.js`, `responsive.spec.js`, `live-native.spec.js`, `live-fixtures.spec.js`, `live.spec.js`, `records.spec.js`, `records-api.spec.js`, `leaders.spec.js`, `compare.spec.js`, `elimination-series.spec.js`, `grouped-thirty-two.spec.js`, `grouped-direct-final-four.spec.js`, `grouped-three-groups.spec.js`, `grouped-standings.spec.js`, `grouped-postseason.spec.js`, `grouped-pages.spec.js`, `historical-direct-eight.spec.js`, `cancelled-season.spec.js`, `excluded-season.spec.js`, `season-status.spec.js`).
- Re-examined ledger entries touching `frontend/e2e/`: closed `F-42` because commit `0591b69` removed the overtime test from `player-shooting-games-layout.spec.js` (now 376 lines), and confirmed `F-02` (`readable-addresses.spec.js:13`) and `F-03` (`support/game-fixtures.js:97`, `game-overview.spec.js:132`) remain open P3 items. Carried-forward open P2/P3 findings outside `live..HEAD` (`F-10`, `F-11`, `F-14`, `F-17`, `F-37`, `F-38`) remain open with no P0 or P1 findings anywhere in the ledger.

## Findings

- `F-42` [P3] closed (flaky OT2 test removed from `frontend/e2e/player-shooting-games-layout.spec.js`)
- `F-43` [P3] open (stale comments referencing deleted `response-cache-fill.spec.js` and `records-layout.spec.js` in `api-response-cache.spec.js:102`, `records-api.spec.js:9`, and `AGENTS.md:316`)
- `F-44` [P3] open (deleting `grouped-four-groups.spec.js` leaves `E2008`-`E2011` `top16Bo5Playoffs` without a direct format/bracket test)
- Carried-forward open P2/P3 findings unchanged in blocking status: `F-02` [P3], `F-03` [P3], `F-10` [P2], `F-11` [P2], `F-14` [P2], `F-17` [P3], `F-37` [P2], `F-38` [P3] (0 P0/P1 findings)

## Remaining risk

- `cd frontend && npm run test:browser` was not re-executed during this review (`Check required: no`); runtime browser test pass relies on the verified local run recorded in `blueprint/context/current-feature.md` (278/281 on initial full run, 9/9 on rerun of the 3 updated `Phase snapshot` specs).
- No unit test command, standalone security scanner, or performance profiler is configured in `AGENTS.md` (unavailable signals).
- Minor unused test-fixture scaffolding remains in a few trimmed specs (such as extra season keys in `grouped-three-groups.spec.js` and `grouped-postseason.spec.js`, unused `located`/`rivals` options in `player-shooting-games-layout.spec.js`, and the exported `player` helper in `support/game-fixtures.js`), and `historical-direct-eight.spec.js` dropped `2020` from its direct-eight loop (18-team non-Play-In coverage now relies on `2022` in `competition-context.spec.js`).
