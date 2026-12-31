# Fix: Reduce repeat season requests and cancel unused reads

**Type:** Fix
**Status:** verified
**Branch:** fix/reduce-repeat-season-requests-and-cancel-unused-reads
**Integration branch:** live

Batch 11 covers PERF-10 in the root `findings.md`. Start from local `live` at `36cf34b`, which includes Batch 10's combined Home request. Leave the root report untracked.

## The problem

`frontend/src/main.jsx` gives every ordinary query five minutes of freshness. Historical pages reload on focus, and `dashboard/homeQueries.js` uses the same five minutes to decide whether to start Home again. Both Records views key all-season answers by the selected year. The shared API client drops React Query's cancellation signal.

Local Chromium baseline on `36cf34b` with Vite, `X-Disable-Live: 1` and the local database. For Home, count additional GETs under `/api/seasons` after the page settles, advance the page clock six minutes and dispatch `visibilitychange` on window. The counts include the catalog and default-season refreshes.

| Action | Before | Target with successful reads and unchanged catalog |
|---|---:|---|
| Refocus `/2025/home` | 12 GETs | 2, catalog and default only |
| Refocus `/2012/home` | 14 GETs | 2, catalog and default only |
| Refocus `/2026/home` | 13 GETs | At most 4, including one Home and one RS race refresh |
| Open the 2026 Record Book and player points, select 2025 and reopen the same metric | 2 more Records GETs | 0 more while fresh |
| Hold the player points fetch and navigate to Teams | No signal supplied | Aborted when no consumer remains |

## The fix

- Use the existing normalized catalog and `["default-season"]` result. Give known, older, single-season data 24 hours of freshness while cached. A future season can be loaded before it becomes the default. Keep the ordinary five minutes for the default, future or uncertain seasons and cross-season answers, including Records, Career and Head-to-head. Never infer a season just from a four-digit player, team or game ID. No added lookup, render gate, persistence or global increase to garbage collection time.
- Preserve explicit invalidation, retries, live scores, saved finals, SSE and the catalog's refresh and unavailable-season handling. Keep Batch 9's five-minute limit for using a fixture as proof to preload game stats in `games/GameDetailPage.jsx`, even when the fixture remains useful for display.
- Keep the public endpoints, server cache and database unchanged. The existing backend Records season-availability finding F-10 is separate. Use the existing catalog guard and the selected valid season in request URLs.

## Build steps

- [x] **Apply season freshness consistently.** Review the actual query key families, explicit overrides and manual freshness checks. Keep the general default numeric if callers need a duration. Use the same policy in Home's cache checks, including when seeding shared widget keys. *Done when:* historical Home and a non-Home page such as Standings reuse fresh data on focus and remount while resident. Current data still refreshes, including after a default-season change. Evicted or invalidated data loads again.
- [x] **Refresh an already open Home together.** Reuse Batch 10's combined request on stale active-season focus. Keep the race separate and content visible. Preserve newer or in-flight data, original timestamps on reuse, per-section fallback and independent retry. *Done when:* the focus targets above hold, refreshed scores appear, a missing section costs only its own GET and a failed aggregate falls back once without retrying the aggregate. Cold entry, season changes and late answers retain Batch 10 behavior.
- [x] **Share the Record Book and record detail.** In `records/RecordBook.jsx` and `records/RecordsPage.jsx`, drop the displayed year from the cache identity. Keep family, metric and applicable per-game mode distinct. *Done when:* switching seasons meets the table target, badges and links follow the correct season, changing metrics or mode fetches the right data, and a stale view refreshes through the currently selected season URL.
- [x] **Cancel superseded requests.** Forward the query's optional `signal` through `lib/api.js`, intermediate helpers and `lib/apiClient.js` to `fetch`. Cover Records, both Career reads, game/team/player/position shots and shot summary, Players filters and Compare player search. Check the different Records fetcher signatures and preserve Career's 404 handling. *Done when:* changing a key or leaving the last observer aborts a held request without retries, empty results, error banners or late replacement. Shared reads continue for remaining observers. Keep existing data visible while replacements load. No signal in query strings or keys. Do not tie a shared Home fill to one widget's lifetime.

- [x] **Repair F-43 through F-45.** *Done when:* closing a Compare picker releases its search without aborting another active picker, Home requests no superseded round data on refocus, and a late browser abort cannot remove a newer request from the test record.
- [x] **Repair F-46 and F-47.** *Done when:* a tab resuming before timers run refreshes missing round data after partial and failed Home responses. An empty schedule stays within four requests and scheduled games retain their results fallback.

## Verify

1. Confirm `/api/health` reports `target: local` before browser runs. Add focused Playwright coverage using the clock, held responses and actual signal or browser abort evidence. Count initiated and completed requests separately under React Strict Mode. Repeat the table and record before/after counts. Check an inactive interval shorter than eviction, a simulated future season, failed default lookup and a four-digit non-season key.
2. Check Records totals and per-game, navigation back to cached detail, and stale refresh. Exercise rapid search changes, leaving a heavy tab and two observers sharing a held key. Keep genuine API errors retryable. Verify Home's active refresh with changed data, a missing section and a failed response.
3. Run root `npm run build` and lint changed frontend files. From `frontend`, run the new tests plus `home-request.spec.js`, `season-catalog-refresh.spec.js`, `load-order.spec.js`, `records.spec.js`, `player-career-layout.spec.js`, `player-shooting-games-layout.spec.js`, `game-shooting.spec.js` and `live-fixtures.spec.js`. The shared client reaches many pages, so also run `npm run test:browser` locally. Compare any failures against `36cf34b`, including the four known Team and Compare failures from Batch 10. Record evidence here for review.

## Results (2026-12-31)

Chromium against Vite and the local database. "Before" was measured again on an unchanged copy of `36cf34b` with the same spec, except the `/2026/home` count, which is this plan's baseline.

| Action | Before | After |
|---|---:|---:|
| Refocus `/2025/home` | 12 GETs | 2 |
| Refocus `/2012/home` | 14 GETs | 2 |
| Refocus `/2026/home` | 13 GETs | 4 (catalog, default, one Home, one RS race) |
| Records reopened after 2026 → 2025 | 2 GETs | 0 |
| Leave held player points for Teams | runs to the end | aborted, no retry |

- **Freshness:** `frontend/src/lib/freshness.js` lists the query families that cover one season. A listed query is fresh for 24 hours only when its season and the default are both in the catalog and it is the older one. All else keeps five minutes. The default `staleTime` is now a function; its two duration readers use `freshTime` (Home) and `FRESH_MS` (the game page's fixture proof). Two explicit five-minute overrides in Compare were removed.
- **Home:** the page starts the combined request on focus, before React Query refreshes the widgets.
- **Aborts:** closing the game Shooting tab or leaving the whole-position choice only disables the query, which React Query does not abort. `useDroppableQuery` cancels those two.
- **Strict Mode:** in development the first mount of a query that takes the signal starts, aborts and starts again. Tests count answered requests. `load-order.spec.js` and `player-shooting-games-layout.spec.js` were changed for this, and the latter now expects the replaced comparison to be aborted instead of arriving late.
- **Checks:** root `npm run build` and ESLint on the changed files pass. The new `request-freshness.spec.js` has 26 cases; the 14 also run on `36cf34b` all fail there.
- **Full browser suite:** 747 of 763 passed. Of the 16 failures:
  - Four expected the old request behavior (one in `load-order`, three in `player-shooting-games-layout`). Updated; both files then passed.
  - Five live tests failed under load (`live-native.spec.js:447`, `:1239`, `:1679`, `:1706` dark, `:2252`) as did `live-fixtures.spec.js:429`. All six passed when run apart from the suite.
  - Six also fail on `36cf34b`: the four known ones, `excluded-season.spec.js:97` and `progressive-disclosure.spec.js:16`.
- **Remaining limitation** — reconnecting to the internet still refreshes Home widgets separately.

### Audit repairs

- Compare detaches a closed or superseded search from its old query key. Tests cover blur, reopening, switching between pickers and two enabled pickers sharing a request.
- On focus the schedule and latest results select the rounds before individual requests start. A simulated move to Round 22 took four GETs, down from six. When both sections were omitted, only Round 22 fixtures and Round 21 highs were added.
- The load-order recorder now matches aborts by Playwright request identity. A late abort preserved the newer `phases` call in Chromium and the same-path replacement in the regression test.
- Root `npm run build`, ESLint on the 20 changed frontend files and `git diff --check` passed. The broader local run passed 233 of 234 cases. The one failure was an ordering mistake in the new assertion for missing fixtures. After sorting both lists, both fallback cases passed and all 92 cases in `request-freshness.spec.js`, `home-request.spec.js` and `load-order.spec.js` passed together. The full browser suite was not repeated for these repairs.
- The follow-up audit passed all 234 targeted cases and identified F-46 and F-47 in additional Home scenarios. Four regression tests now cover those scenarios. Three failed before the repair. All four pass afterward.
- A six-minute wall-clock jump before timers run now refreshes Round in review from 27 to 56 points after either a partial answer or a 503. With no scheduled games the refresh uses four GETs. When games remain, a missing results section still adds exactly one GET.
- After F-46 and F-47, all 132 local Chromium tests passed across request freshness, Home requests, catalog refresh, load order, Home layout, round status and form charts. The root build and ESLint on all 20 changed frontend files passed. The full suite was not repeated for these Home-only changes.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":10856,"specSha256":"bc5522e5639042c9411c72ac58eece3697048630b558434ffd190fc04926c14f","branch":"refs/heads/fix/reduce-repeat-season-requests-and-cancel-unused-reads","head":"36cf34b9e5dd22cca965ce0daca102a533ef4ef0","baseRef":"refs/heads/live","baseCommit":"36cf34b9e5dd22cca965ce0daca102a533ef4ef0","sourceTree":"6c0b56bf2e35d8547815d03a44ef416f4503437e","absentOptional":[]} -->

## Findings

### reduce-repeat-season-requests-and-cancel-unused-reads/F-43 [P2] closed - Compare keeps an abandoned player search running after the picker closes

**File:** frontend/src/comparisons/ComparisonsPage.jsx:188-193, 271-280 and frontend/e2e/request-freshness.spec.js:426-445
**Found:** 2026-12-31 by /audit (scope: current, lenses: performance, tests)
**Why it matters:** A closed picker still observes its last debounced key with enabled set to false. In Chromium on /2025/compare?view=players, I held Player A's nav search and focused B. The signal remained active. In a second run B also searched nav, then changed to llull. A was closed and B showed Llull, but the original nav request still ran until navigation to Teams. The test changes both pickers' keys and treats the closed picker as a waiting consumer.
**Suggested fix:** Detach the closed picker's search from the old key or cancel only when that key has no enabled consumers. Cover blur, reopening and the A to B sequence above. Verify shared cancellation with two genuinely enabled observers so a still-needed read survives.
**Resolution:** Re-reviewed the picker and its blur, reopen, replacement and simultaneous observer tests. Only an open picker whose typed value matches its debounced value observes that search. The shared request survives the first observer leaving and aborts when the last one leaves.

### reduce-repeat-season-requests-and-cancel-unused-reads/F-44 [P2] closed - Home requests obsolete round data when the combined refresh advances the round

**File:** frontend/src/dashboard/homeQueries.js:19, 37-43, 67-73, 130-147 and frontend/src/dashboard/Dashboard.jsx:77-79
**Found:** 2026-12-31 by /audit (scope: current, lenses: performance, tests)
**Why it matters:** On focus, the old round queries wait for the combined answer. Its new round keys do not match their old keys, so they fetch the superseded sections individually. In Chromium I advanced the clock six minutes on /2026/home and returned a complete answer moving the upcoming round from 21 to 22 and reviewed round from 20 to 21. Home showed Round 22 but made six GETs, including round 21 fixtures and round 20 highs. The target is at most four with successful reads and unchanged catalog.
**Suggested fix:** Let the refreshed schedule and recent results select the dependent keys before individually refetching round data. Keep fallback for a missing section of the still-selected round and for aggregate failure. Add a rollover case that checks the new content and all started requests, including the absence of old round GETs.
**Resolution:** Re-reviewed the dependent queries after the F-46 repair. Chromium showed Round 22 with four GETs and no superseded round reads. With both sections omitted on rollover, the only extra calls fetched Round 22 fixtures and Round 21 highs. The same-round and failed-response checks also passed.

### reduce-repeat-season-requests-and-cancel-unused-reads/F-45 [P3] closed - A late abort can erase a different request in the load-order tests

**File:** frontend/e2e/load-order.spec.js:16-34, 168, 257
**Found:** 2026-12-31 by /audit (scope: current, lens: tests)
**Why it matters:** The recorder removes the last matching path for every abort. After calls is cleared, lastIndexOf can return -1 and splice removes the most recent unrelated call. Using this recorder in Chromium, I held /2025/games/4/shots, cleared calls, completed /2025/phases and aborted the held request. The recorded list went from [phases] to empty. Matching by path can also remove a new request for the same path.
**Suggested fix:** Track the Playwright Request object in each measurement and discard only the matching aborted request. Clear that tracking together with the recorded calls. Check that an old abort leaves the next measurement intact, including when the new request uses the same URL.
**Resolution:** Re-reviewed the Map keyed by Playwright request object and the measurement resets. The regression test preserved both the phases request and a replacement for the same URL. The Chromium probe also retained phases after the older shots request aborted.

### reduce-repeat-season-requests-and-cancel-unused-reads/F-46 [P1] closed - Home can keep stale round data after a failed or partial refresh

**File:** frontend/src/dashboard/homeQueries.js:42, 81, 139-149, 166-170
**Found:** 2026-12-31 by /audit (scope: current, lenses: quality, tests)
**Why it matters:** The round queries defer focus to Home. Its fallback uses the stale flag from the last observer result, which can still say fresh when elapsed time already exceeds five minutes. In Chromium on /2026/home, advancing wall time six minutes with page.clock.setSystemTime before visibilitychange simulated resuming before timers fire. With roundHighs omitted, no highs request ran and Round in review kept 27 points despite the individual endpoint being set to return 56. With a 503 for Home, both Round 21 fixtures and Round 20 highs were skipped. Running timers with fastForward instead fetched the missing data and displayed 56 in both cases.
**Suggested fix:** Check the exact active round's freshness by elapsed time at fallback, using the same policy as isMissing. Avoid filtering again by the observer's stale flag. Preserve fresh and in-flight reads. Cover both a missing section and a 503 with a wall-clock jump, asserting the refreshed value and requested keys.
**Resolution:** Re-reviewed the elapsed-time and in-flight checks in isMissing and the exact active-key fallback. Repeated the six-minute wall-clock jump and the timer-driven control in Chromium. Both refreshed 27 points to 56 after a partial response and a 503. The partial response fetched only the missing highs among round queries. The 503 fetched both fixtures and highs.

### reduce-repeat-season-requests-and-cancel-unused-reads/F-47 [P2] closed - Home fetches regular-season results after the schedule empties

**File:** frontend/src/dashboard/homeQueries.js:19, 53-57, 114 and frontend/src/dashboard/UpcomingGames.jsx:78-81
**Found:** 2026-12-31 by /audit (scope: current, lenses: performance, tests)
**Why it matters:** When the last scheduled game finishes, the API intentionally returns null for regularSeasonResults (backend/src/routes/seasons.ts:1878-1879). The old Upcoming games query is still enabled when focus starts. It interprets that null as a missing section and downloads the entire results list for cards that have disappeared. In Chromium, a successful /2026/home refresh with an empty schedule and unchanged catalog showed Season overview but started five GETs including /2026/phases/RS/results. The target is at most four.
**Suggested fix:** Let the refreshed schedule determine whether Upcoming games still needs results before starting an individual fallback. Test a transition to zero games and keep the fallback when games remain and results are missing.
**Resolution:** Re-reviewed the results query and the refreshed schedule check. Both the timer-driven test and a separate wall-clock jump showed Season overview with four GETs and no results request. The control with upcoming games still fetched the missing results once.
