# Fix: Load player shooting comparisons on demand

**Type:** Fix
**Status:** verified
**Branch:** fix/load-player-shooting-comparisons-on-demand

Batch 6 covers PERF-06 in the root `findings.md`. Start from local `live` at `d534065` with Batches 1 through 5.

## The problem

Opening Player > Shooting downloads the player's shots and the entire position's shots. `frontend/src/lib/shootingData.js` expands every row. `PlayerShootingSection.jsx` groups and classifies them all to suggest one rival. Selecting the pool also rebuilds thousands of shot objects on each render. Batch 5 reduced transfer size, but the browser still processes every attempt.

Local E2025 RS measurements for the comparison request alone. Profile sizes are estimates from projecting the same data into shooter metadata, total attempts and 14 zone counts.

| Position | Shooters | Shots | Current JSON bytes | Estimated profile bytes |
| --- | ---: | ---: | ---: | ---: |
| Guard | 139 | 22,798 | 710,875 | 18,012 |
| All players | 329 | 48,864 | 1,516,863 | 42,415 |

## The fix

- Add `GET /api/seasons/:seasonCode/shots/summary?phase=RS&position=Guard` in `backend/src/routes/seasons.ts`. Mirror the existing `/shots` season, phase, format and query validation. Omitted position means all players. Return `{ players: [{ personCode, name, club, games, attempts, zones }] }` with integer attempt counts in `frontend/src/lib/shotZones.js`'s `SHOT_ZONES` order. No coordinates. Use the normal response cache, shared across players in that season, phase and position.
- Reuse the field-goal scope, registration matching and shooter metadata in `backend/src/db/season-games.ts`. Count each shot once across transfers, sum appearances and show the latest club TV code. Aggregate in bulk without per-player queries. Keep missing coordinates and `(-1, -1)` in attempts but out of zones. Prove parity with the existing classifier, including boundary cases. Keep the existing raw endpoints intact.
- Fetch own shots and profiles in parallel once the game log confirms games in the phase. Preserve the current similarity calculation, left/right grouping, located-shot denominator, attempts per game, 20-attempt and positive-games eligibility, fallback and tie order. Keep the picker sorted by attempts, exclude the current player and preserve search, club labels and the Most similar tag.
- In `frontend/src/lib/api.js`, `shootingData.js` and `PlayerShootingSection.jsx`, use distinct query keys for profiles and raw data. Reuse `usePlayerShots` for just the suggested or chosen rival. The default Zones view already needs individual attempts for period and context filters. Fetch the full position only on an explicit All selection. Exclude the current player from pooled shots, player counts and game totals. With no rivals, show the player's court and an empty comparison without fetching the pool.
- Memoize picker options and combined shots. Keep the studio's presentation and filters across rival changes. Preserve loading, no games, no shots, missing locations and retry behavior. A late response must never appear under the wrong player or phase. Keep the picker usable if a comparison fails. Leave Team, Game and Live shooting behavior unchanged.

## Build steps

- [x] Add the summary route and focused API coverage. *Done when:* per-shooter totals, zones, games and club match the existing raw data, invalid queries fail consistently and repeat requests hit the cache.
- [x] Switch Player Shooting to profiles and on-demand comparisons. *Done when:* the same rival and figures appear, only the displayed players' raw shots load by default, and the pool loads only when chosen.
- [x] Extend the existing Player Shooting tests and record measurements. *Done when:* both viewport sizes pass the checks below and the measured comparison data meets the size targets.
- [x] Repair audit findings F-39, F-40 and F-41. *Done when:* a cached position is unpacked only while it is chosen, a chosen period stays visible and can be undone after a rival change, and the comparison failure test runs at 390 px.

## Verify

1. Confirm `/api/health` reports `"target":"local"` before API probes or browser tests. Compare profiles with raw `/shots` for E2025 RS Guard, Forward, Center and omitted position. Include an empty phase, a traded shooter, missing locations, invalid filters and a case where no rival meets the threshold.
2. On desktop and mobile, compare Carsen Edwards (`011987`) before and after. Check the suggested rival, a manually selected rival, All guards and switching back. Check Shooting zones, Shot map, overtime, context filters and per-game figures. Simulate slow and failed rival requests, retry and phase changes. Update `player-shooting-games-layout.spec.js` mocks to distinguish own shots, each rival, summary and pool. Assert request paths and counts.
3. Record cold and warm bytes, request count and time until both courts are usable. Include the extra rival request in the comparison. Target at least 90% less decoded JSON for the summary alone and 60% less for summary plus rival versus the old position response on the Guard and all-player samples. Report actual wire bytes separately because small summaries may be below Batch 5's gzip threshold. Confirm no pool-sized classification work on normal entry.
4. Run `npm run build` at the root. From `frontend/`, run the new API checks and `npx playwright test player-shooting-games-layout.spec.js api-response-cache.spec.js responsive.spec.js`. If shared studio or zone code changes, also run the Team and Game Shooting specs.

## Results (2026-12-30, local database)

**Data.** The summary equals the raw `/shots` data for all 364 season, phase and position scopes (1.13 million shots), including the shots on the 125 cm radius. A flat `sqrt(x² + y²)` in SQL would have misplaced (35, 120), which JavaScript's `Math.hypot` puts just outside the restricted area. E2007 RS has such shots and is a test case.

**Suggestions.** 931 of 935 E2025 suggestions match the old ones. The other four are exact ties, which the old code settled by the order of an unordered query. Ties now follow each shooter's first shot of the phase. The same applies to players with equal attempts in the picker.

**Page.** Old and new production bundles show the same text for Carsen Edwards at 1280 and 390 px: suggested rival (Nadir Hifi), chosen rival, All guards and back, both views and a context filter. Overtime was compared with Tyler Dorsey, since Edwards and Hifi have none.

| E2025 RS | Decoded JSON | Wire (gzip) | Cold | Against the old response |
| --- | ---: | ---: | ---: | --- |
| Old Guard response | 710,875 | 141,406 | 684 ms | |
| Guard summary | 18,012 | 5,074 | 500 ms | 97.5% less, 77.5% less with the rival |
| Old all-player response | 1,516,863 | 358,511 | 259 ms | |
| All-player summary | 42,415 | 11,033 | 197 ms | 97.2% less, 87.9% less with the rival |
| Rival (Hifi) | 141,631 | 10,034 | 16 ms | |

Opening the tab for Edwards takes 3 shot requests and 26,983 wire bytes, before 2 and 152,872. Both courts were usable on desktop after 579 ms cold (before 734, one run each) and 95 ms warm (before 106, median of 3). On an emulated phone (1.6 Mbps, 150 ms latency, 4x CPU, warm, median of 6) the player's own court took 4.7 s and both courts 5.7 s, before 6.9 s for both. Headless rendering inflates the phone times, so compare them only with each other.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":7407,"specSha256":"d4570c37754969de60e023fff0828d7c01f9b7ae5d6529525127b518c57c4677","branch":"refs/heads/fix/load-player-shooting-comparisons-on-demand","head":"d53406525347c9211b9e3fba76c12c0d495b12c5","baseRef":"refs/heads/live","baseCommit":"d53406525347c9211b9e3fba76c12c0d495b12c5","sourceTree":"af80f3dcc7e1575dc2b258e9f74ab4b1e974ea8d","absentOptional":[]} -->

## Findings

### load-player-shooting-comparisons-on-demand/F-39 [P2] closed - Returning to Shooting unpacks the entire cached position for an individual comparison

**File:** frontend/src/lib/shootingData.js:80-90 and frontend/src/players/PlayerShootingSection.jsx:89-101
**Found:** 2026-12-30 by /audit (scope: current, lens: performance)
**Why it matters:** Disabling the pool query stops the fetch but its selector still runs on cached data when a new observer mounts. In Chromium at 390 px, open E2025 RS Carsen Edwards, choose All guards, switch to Overview and reopen Shooting. Nadir Hifi is selected with no new pool request, yet unpackPositionShots maps 22,798 rows again. Development Strict Mode did this twice. Request counts alone miss this work.
**Suggested fix:** Keep the compact rows in the query cache and run unpackPositionShots in a memo gated by the explicit pool selection and the cached data. Return the stable empty array while disabled. Verify the same navigation never unpacks the pool until All is selected again.
**Resolution:** Fixed and re-reviewed 2026-12-30. The cache keeps the compact rows and usePositionShots gates unpacking on the pool selection. The regression test passed. In a separate 390 px Chromium run, reopening Shooting showed Hifi and made zero passes over the 22,798 rows. Selecting All guards again unpacked those rows without another request.

### load-player-shooting-comparisons-on-demand/F-40 [P2] closed - A selected overtime disappears from the controls when switching rivals

**File:** frontend/src/games/ShootingStudio.jsx:86-87,101,148-149 and frontend/src/players/PlayerShootingSection.jsx:93-101
**Found:** 2026-12-30 by /audit (scope: current, lens: quality)
**Why it matters:** Period choices come only from the shots currently loaded. The active filter survives when its option disappears. At 320 and 390 px on E2025 RS Carsen Edwards, choose Tyler Dorsey, select OT2, then switch back to Nadir Hifi. Both courts say no attempts match. Only All and Q1 through Q4 remain, none pressed, and Clear filters is hidden. The quarter table still reports OT2. This pre-existing control behavior also affects the new loading state while a rival's shots are absent.
**Suggested fix:** Preserve the selected period in the available options while it is active, including during loading, so the filter remains visible and the user can return to All. Add a case where only the outgoing rival has overtime shots and confirm clearing restores the figures.
**Resolution:** Fixed and re-reviewed 2026-12-30. ShootingStudio includes the active period in the choices. In Chromium at 320, 390 and 1280 px, switching from Dorsey to Hifi kept OT2 visibly selected and All restored Hifi's figures. A separate 390 px probe confirmed OT2 remained selected both while Hifi's response was held and after his court finished loading.

### load-player-shooting-comparisons-on-demand/F-41 [P3] closed - The mobile comparison failure test actually runs at desktop width

**File:** frontend/e2e/player-shooting-games-layout.spec.js:405-408 and frontend/e2e/support/player.js:8
**Found:** 2026-12-30 by /audit (scope: current, lens: tests)
**Why it matters:** The test sets a 390 px viewport before veteranPlayer resets it to 1280 px. The late response, error and retry assertions therefore miss mobile layout behavior. A separate audit probe at 390 px confirmed the error and retry flow currently works.
**Suggested fix:** Resolve the veteran player first, then set the viewport to 390 px before opening Shooting. Assert the width at the start of the interaction.
**Resolution:** Fixed and re-reviewed 2026-12-30. The test sets 390 px after veteranPlayer and asserts window.innerWidth before the interaction. It passed. A separate 390 px Chromium probe confirmed that an unavailable Dorsey comparison recovered on Retry.
