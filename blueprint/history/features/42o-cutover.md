# Feature: Cutover

**From build-plan:** feature 42o
**Build attempt:** 1
**Status:** verified
**Branch:** feature/cutover
**Integration branch:** live

## Goal

Make Live part of the main site in development and production builds. A fan can open Live or a current-season game at its ordinary address, follow the score through corrections and read the published report there. Prepare a reversible hosted switch with one active collector. This feature delivers the local code, tests and rollout instructions.

## In scope

- Promote the native Live list, game detail, visible fixture scores and passive indicators to their normal routes. Remove the external handoff and the need to type or generate `native=1`.
- Keep the current site's navigation, theme, responsive layout, accessibility, historical browsing and official results. Retain development-only replay and source health.
- Retire the demo URL lookup, wake requests and configuration dependencies. Update the repository's tests, configuration examples, Render manifest and documentation.
- Specify the deployment order, checks, stop conditions and fallback in `LIVE_READINESS.md`. Record local evidence separately from pending hosted work.

## Out of scope

- No merge to `master`, push, deployment, real feed traffic, hosted database or environment changes, cache purge, service suspension or demo retirement. Each external action needs separate approval. Do not edit the sibling app or its recordings.
- No new flag, parallel service, redirect fallback in application code, public diagnostics, polling policy, API redesign, warehouse writes, data migration or change to official standings or bracket outcomes. Keep unrelated fixes separate.

## Build loop

Start from local `live` with 42n integrated. Check local `master` for missing relevant fixes before final verification. Report any that need integration. Use small ordered steps with focused checks, one feature review at the end and no checkpoint commits. Apply the configured regular gates, including the independent-review decision for the actual change. `/complete` owns the feature commit and separately approved squash merge into `live`. A local completion does not approve rollout.

## Build steps

- [x] 1. **Isolate developer tools before promoting the screens.** Guard Replay lab entry, query handling, file reader, sample, Source health panels and their imports at the development build boundary. Keep the normal scoreboard and analyses usable without the tools. Preserve development playback, error handling, rewind, exit and passive diagnostics. Inspect all imports that become reachable when the existing preview guards go away.
  **Done when** the development browser tests can open replay on a quiet day, seek and exit without creating live demand, and inspect source health without extra traffic. Build and inspect the output for developer code and assets. Repeat that production check once the native screens are public in steps 2 and 5.

- [x] 2. **Switch the Live list and game detail together.** Use the existing lazy route at `/:season/live` for the native list. Replace the external page implementation and retire its opening, retry, theme forwarding, countdown and location replacement logic. Keep the current-season tab between Home and Overview on desktop and mobile. Replace older-season Live addresses with the current season's Live address. Render eligible unpublished current-season games at their existing canonical game paths in both builds, including direct entry and reload. Keep the published report and historical route independent of the live service.
  Remove the preview switch from page selection, links and return targets. Preserve valid analysis tabs, filters and history state during canonicalization. Previously shared URLs with `native=1` must still reach the same content. Use existing router state to remember a Live origin separately from current-season eligibility. Preserve Back to Live for those entries through publication, and the ordinary Games return with round and phase for ordinary report links. Keep valid fixture return origins. Avoid treating every current-season report as a Live entry. Replace redirect assertions and migrate affected Live tests in this step.
  **Done when** ordinary Live and game addresses work in the browser on a game day and quiet day without an external navigation, URL lookup or wake probe. Test a historical Live URL, direct game entry, an old preview bookmark, reload, correction, publication, Back and focus return. Confirm that production serves the native screens, ignores replay parameters and contains no developer controls, sample or recording parser.

- [x] 3. **Enable fixture scores and passive navigation in both builds.** Trace all remaining preview-only checks and link builders in the navigation, Home dashboard, fixture hooks and postseason. Remove only those restricting native coverage to development. Preserve current-season, active-format, matchup, game-window, visibility and publication checks. Keep scheduled game-day messaging distinct from confirmed live counts. Retain shared helpers still used by Home. Keep internal destinations and validated return context, including Compare selections, expanded team rows, season filters and scroll position.
  **Done when** tests follow plain game links from Home, Games, team schedules and next game, Compare, season Overview and postseason, then return to the correct place. A score-only card never opens a detail stream. Multiple views share eligible requests, and indicators reuse confirmed data without keeping collection alive. Verify historical, hidden, unrelated, postponed and cancelled cases make no live demand. An official score or series result wins over a provisional one.

- [x] 4. **Remove the external service dependency.** After the frontend stops consuming it, remove the exact `GET /api/live` URL lookup and `GET /api/live/status` wake handler, shared wake promise, URL validators and unused client helpers. Remove both demo variable dependencies from startup, local examples, Render configuration and active setup instructions. Check remaining references for legitimate native API, historical documentation or shared schedule use. Preserve the native router mount, API response isolation, CORS, ordinary health checks, static app fallback and warehouse cache.
  **Done when** a controlled local start of the built app succeeds with neither demo variable set. Leftover values cannot trigger contact with the demo. Both retired paths give the normal missing API route response with no URL, readiness result, SPA HTML or outbound request. The passive collection status, native summaries, detail, SSE, season API, health and frontend deep links work as before. Missing or invalid required database, port and origin configuration still fails safely. Verify with an isolated environment and loopback HTTP checks.

- [x] 5. **Prove the production path and document the switch.** Run the final checks below against the integrated client and built single-service Express path. Use controlled fixtures, a local database and a fake upstream. Check for remaining preview-only behavior, production-only imports, stale external calls, route collisions, cached streams and unintended collection. Record the tested revision, commands, environment, observations, skipped checks and specific failures. Update the README and readiness guide with the switch and reverse sequence below.
  **Done when** a production-build browser check reaches Live, visible scores, an open game and the published report on normal URLs without the demo, including on reload. Live responses arrive incrementally without cache reuse, the collector stops after demand ends and developer tools are absent. The documented checklist identifies the single collector at every transition and supplies a usable fallback. Local evidence, pending public-host checks and pending real-game observations are clearly distinguished. No hosted operation is performed.

- [x] 6. **Isolate ordinary browser tests (F-23).** Block unmocked Live game requests before demand starts, including against an already running backend. Check all three paths against an eligible synthetic game, preserve passive status and synthetic browser responses.
- [x] 7. **Preserve missing timeout counts (F-22).** Round-trip missing and invalid counts separately from zero.
- [x] 8. **Keep corrected scores through expiry (F-19, F-24).** Exercise a withdrawn final with and without a saved response. Announce score changes on the main board without announcing the clock.
- [x] 9. **Keep play history honest (F-20, F-21).** Compute scoring deltas before filtering. Verify a partial third quarter cannot invent runs, durations, period totals or rotations, and verify complete history restores them.

- [x] 10. **Preserve missing period scores (F-25).** Verify that the tracker and quarter wins require both reported values and distinguish a reported zero from no value.
- [x] 11. **Reject incomplete performance ratings (F-26).** Verify player and team ratings retain the last valid box score when a rating is absent or malformed. Accept reported signed integers and zero.
- [x] 12. **Check for the final play (F-27).** Verify that an early play feed with a final Header cannot extend leads, droughts or rotations to the buzzer. Restore the figures when the full timeline arrives.
- [x] 13. **Handle unscored makes (F-28).** A made shot without a running score must break the scoring sequence. Check the following free throw, period totals, full-game analysis and recovery after a correction.
- [x] 14. **Handle empty play lists (F-29).** Preserve reported timeout totals including zero. Show unavailable for missing counts and filtered free throws until plays arrive.
- [x] 15. **Count unattributed shots once (F-30).** Include them in team and period figures and omit blank player choices. Verify player filters independently.
- [x] 16. **Describe cumulative fouls (F-31).** Verify that Overview labels Header fouls as game totals.
- [x] 17. **Require usable timing for timed statistics (F-32).** Keep the play sequence visible. Verify game flow and rotations wait for missing score times and rotations wait for substitution times. Check recovery after corrections.
- [x] 18. **Match play sides explicitly (F-33).** Use permanent fixture codes while Header codes are missing. Verify both sides, neutral unknown clubs and recovery with the Header.
- [x] 19. **Validate made-shot gains (F-34).** Compare a made shot with its reported change. Keep cumulative scores, suppress unsupported gains and runs and verify recovery when an omitted basket arrives.
- [x] 20. **Confirm the final from Header (F-35).** An end-of-game play cannot promote a retained break score to final. Verify a failed Header, a conflicting end score, recovery, the ten-minute correction window and the six-hour fallback.
- [x] 21. **Distinguish unavailable usage from zero (F-36).** Require positive, valid minutes for both team and player. Verify a correction restores usage and players with no possessions retain a real zero.

## Files / areas

- `frontend/src/App.jsx`, `frontend/src/season/NavBar.jsx`, season navigation and `useDefaultSeasonCode.js`. Follow the actual mobile and desktop link builders and any URL normalization or analytics code consuming the preview marker.
- `frontend/src/live/LivePage.jsx`, `NativeLivePage.jsx`, `LiveCards.jsx`, `NativeGame.jsx`, `LiveAnalysis.jsx`, `LiveIndicator.jsx`, `useCardReturn.js`, `useFixtureScores.js`, `useLive.js`, `ReplayLab.jsx`, `SourceHealth.jsx` and `replay.js`. Keep one production implementation. Check `liveWindow.js` against its remaining Dashboard caller before removing obsolete logic.
- `frontend/src/games/GameDetailPage.jsx`, `frontend/src/dashboard/Dashboard.jsx`, `frontend/src/postseason/MatchupDetail.jsx`, existing team, Games, Compare and Overview fixture consumers, `frontend/src/lib/api.js` and `pagePaths.js`.
- `backend/src/index.ts`, `backend/src/config/env.ts`, `backend/.env.example`, `render.yaml`, `README.md` and `LIVE_READINESS.md`. Use `backend/src/routes/live.ts`, `backend/src/live/`, `backend/drizzle/live/` and `backend/src/response-cache.ts` as contracts to verify.
- `frontend/e2e/live.spec.js`, `live-native.spec.js`, `live-fixtures.spec.js`, affected navigation, report, API and layout specs, `frontend/scripts/check-live-client.mjs` and `backend/scripts/check-live-*.ts`.

## Data / contracts

### Routes and viewer experience

- Use the existing year-based site paths and game slug helper. Normalize identity to EuroLeague season code and numeric game code 1 through 9999. No new game URL or query parameter is required for native content. Keep legacy preview markers inert. Preserve valid tab selections when the report takes over. Restrict return targets to the existing internal routes and current season. Never forward an arbitrary query or state destination to another origin.
- Use the site's default season and viewer-local day, including schedule pagination, a game crossing midnight and a changed tip-off. Keep live games first, upcoming by tip-off, awaiting updates, finished games and schedule changes. Preserve next-round and empty fallbacks. Handle loading, unknown status, missing games, unavailable schedules, denied or delayed feeds, partial data, no saved result, retry and unexpected errors without trapping navigation. Preserve the last trustworthy score with a delay notice. Missing values stay unavailable. Never display a fabricated zero or final.
- Keep the mobile pinned score, all eight native analysis tabs, links, filters, Back, keyboard and focus restoration. Preserve both site themes, 320px minimum, 640px and 1024px layout transitions, reduced motion, visible focus, contrast, chart alternatives and textual status cues. Render data as safe text. Announce meaningful changes without clock chatter. Use the existing accessible error and retry patterns.

### Demand, storage and delivery

- React shares one visible-score query in bounded batches and one detail stream for the open game. Express owns validation, eligibility, highest per-game demand, collection, revision order, persistence and lease ownership. Hidden and abandoned viewers expire. Late joins keep honest gaps. Ignore stale or wrong-game responses. Restore snapshots on reconnect and preserve confirmed corrections.
- Before five minutes to tip-off use schedule information. Skip ineligible games. Visible eligible cards request Header only every 15 seconds. Upgrade immediately to all seven sources on open. Header, BoxScore and PlayByPlay normally refresh every 15 seconds. Points, Evolution, Comparison and ShootingGraphic use 22.5 seconds. Preserve concurrency limits, backoff and the upstream 403/429 halt.
- Keep the 60-second navigation grace before downgrade or shutdown. Hard limits take precedence. During the ten minutes after a confirmed final, poll each source at most once every two minutes. Retain the six-hour missing-final limit. With no viewers, finish pending writes and release the lease. No recurring live SQL, renewal, cleanup or upstream work while idle. Health, passive navigation and unrelated pages cannot start collection.
- Keep summaries in memory and changed details in PostgreSQL `live` for seven days. Preserve fenced writes, recovery and failure isolation. A published warehouse report wins over retained results and stale previews. Never write to the warehouse.
- Preserve `GET /api/live/collection`, `/api/live/games?season=YYYY&games=N` including existing bounded lists, `/api/live/games/:season/:game` and its `/events` stream. Keep existing response shapes, selection and origin checks, bounded requests, safe errors, slow-client handling, SSE snapshot/update revisions, heartbeats and reconnects. Verify `Cache-Control: no-store, no-transform`, SSE content type, origin buffering controls and actual incremental arrival. Keep browser, Express and edge cache bypass for live responses and existing warehouse caching.
- Preserve `/api/health` as a passive health check. Keep server-only database configuration, the single frontend origin, local database selection and optional public `VITE_API_URL`. Production uses the built React app served by Express on the same origin per `render.yaml`. Never read the real environment files, log secrets or include credentials in browser assets.

### Switch and fallback to document

1. Identify the last working external-redirect release and its configuration before rollout. Confirm the actual target revision, compatible existing live schema and lease setup, one collector owner, cache bypass, shutdown procedure and fallback availability. Do not assume the independent demo honors the native lease. Record any missing deployment prerequisites as blockers to the hosted switch.
2. Plan an approved quiet window. Drain the demo, account for outstanding viewers, old clients and overlapping instances, and verify upstream work has stopped before admitting native demand. Retain a recoverable demo until acceptance. No simultaneous collection. If exclusivity cannot be demonstrated, stop the switch.
3. After a separately approved deployment, repeat the 42n public edge and Render checks on the exact revision with normal browser caching. Verify same-origin routes, no external wake calls, one active owner, uncached incremental SSE, reconnect, official publication, idle release and ordinary site health. Record game-night results as observed. Keep unobserved cases pending.
4. On duplicate polling, upstream refusal, stale or buffered streams, persistent idle work, broken navigation or incorrect handover, stop the exercise. Before any approved fallback, drain native viewers and instances, finish writes, verify lease release and no upstream work, then restore the known working redirect release with its required configuration and only the demo collecting. Recheck public routes, caches and health. Keep existing data intact. Permanent demo retirement and removal of hosted rollback settings require separate decisions.

## Testing

- No project Verify or unit test command is declared. Use `npm run build` from the root, frontend lint for touched files, `node frontend/scripts/check-live-client.mjs`, and from `backend` run `node --import tsx scripts/check-live-api.ts` and its `--built` mode after building. Reuse the foundations, collector and storage checks from `LIVE_READINESS.md`. Use only an isolated scratch cluster for persisted tests. Distinguish in-memory results from actual PostgreSQL evidence.
- Before any browser run, confirm `GET /api/health` reports `target` equal to `local` on the development backend. Production health omits this field, so separately prove the isolated built process uses local inputs. Block real upstream and demo requests. Use fixed time and synthetic fixtures, including for ordinary pages that can now create live demand. Never depend on today's actual games.
- From `frontend` run `npx playwright test live.spec.js live-native.spec.js live-fixtures.spec.js responsive.spec.js postseason-layout.spec.js detail-back-links.spec.js back-link-scroll.spec.js` and relevant API and report checks. Replace obsolete wake tests with observable native behavior. Keep coverage for old links, current-season redirects, quiet days, loading, errors, corrections, late joins, publication, visibility, keyboard and focus. Check both themes and breakpoint screenshots.
- Run `npm run test:browser` from `frontend` for final routing and shared navigation coverage. Compare failures with the unchanged base when necessary, including the previously observed player-career layout failures. Report failures explicitly. Do not weaken checks, waive a failure or include unrelated repairs.
- Rehearse the built app locally without demo variables, using the 42n controlled delivery approach. Verify both browser behavior and production artifact exclusion. Do not infer public edge behavior, hosted cost or a successful real game night from local checks.

## Notes for the AI

- Reuse existing components, hooks, API handlers and test tools. Keep the native route lazy and isolate development-only imports at build time. Avoid a new deployment switch or separate runtime.
- The 42n readiness record leaves public delivery and real game-night evidence pending. Local preparation can proceed. Keep these visible in the release decision and do not claim the hosted cutover is complete.
- Preserve completed feature history and user-owned plans.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":20624,"specSha256":"9400d76b256e3729952c949f499cfbcd5e7e82889b6edc597e418a566ef1dec5","branch":"refs/heads/feature/cutover","head":"9d2e4e547616b5b1c18057c6979c238dacb2a980","baseRef":"refs/heads/live","baseCommit":"27dbf30e804f654699b41ea04c534588f8400a13","sourceTree":"6df43950dc13262aba0278de5e182b28da29e726","absentOptional":[]} -->

## Findings

### 42o/F-16 [P3] closed - A live URL with a subpath can probe the wrong health endpoint

**File:** backend/src/index.ts:46
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Configuration accepts a URL with a path and no trailing slash. Relative URL resolution replaces that final path component when building the health URL. A healthy live app hosted in a subdirectory can therefore leave its visitors at the waiting screen until they use the manual link.
**Suggested fix:** Normalize the configured app path before resolving `api/health`, or validate that the live app URL is an origin if subpath deployments are unsupported.
**Resolution:** Independent review of b44cc36 confirmed that the demo health probe, URL setting and frontend callers were removed. The native router has no external wake path.

### 42o/F-18 [P3] closed - Shared tab panels lack accessible names tied to their tabs

**File:** frontend/src/lib/TabStrip.jsx:103
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The shared component moves focus to a `tabpanel` but does not give it an accessible name or reference the active tab. Screen-reader users can lose the context of the panel they just opened.
**Suggested fix:** Use panel-scoped tab IDs and label each shared panel from its active tab.
**Resolution:** Round 2 F17 gives each strip unique IDs and names panels from the selected tabs before focus. Independent review at b44cc36 verified that TabStrip uses useId and TabPanel assigns aria-labelledby from the selected controls in a layout effect before moving focus. LiveAnalysis uses the matching live-content ID.

### 42o/F-19 [P1] closed - A withdrawn final reappears when the live window ends

**File:** frontend/src/live/useRetainedGame.js:48-54
**Found:** 2026-12-23 by /audit (scope: current; lens: quality)
**Why it matters:** The hook remembers a final but never clears it when a newer confirmed Header resumes play. It then prefers that old final to any non-final stored view. In an isolated run of the hook with simulated state and query inputs, a final at 85-82 was withdrawn at 85-85. At 370 minutes the screen reverted to Final 85-82 even with the corrected non-final snapshot available. A missing final must stay unknown.
**Suggested fix:** Invalidate a remembered final on a newer confirmed retraction. Keep the latest reliable non-final score available as a last recorded score. Test the transition across expiry with a retracted final and both a working and unavailable archive. Keep the existing fallback for an unchallenged final.
**Resolution:** Retain the latest confirmed stream detail including a retraction, compare its timestamp with the archive and stop showing live status after expiry. Browser checks passed with and without a saved response and for an unchallenged final.
**Re-review at 8781172:** The latest confirmed view replaces the remembered final. Reviewed both archive cases and the unchallenged final case.

### 42o/F-20 [P1] closed - Selecting a period invents a scoring run

**File:** frontend/src/live/components/PlayByPlayTab.jsx:101 and frontend/src/live/lib/pbp.js:200-217
**Found:** 2026-12-23 by /audit (scope: current; lens: quality)
**Why it matters:** Filtering plays before computing the score change resets the previous total to 0-0. With Q2 ending 43-42 and Q3 starting with a made two at 45-42, pbpRows correctly returned a gain of two for the full list. Passing only Q3 returned a gain of 45 and a 45-0 run tag on that basket.
**Suggested fix:** Compute deltas and run tags in game order before filtering rows by period, or pass through the prior score and run when building period rows. Test the same basket with and without the Q3 filter.
**Resolution:** Play-by-play now computes gains before filtering. A Q2 score of 43-42 followed by 45-42 stayed +2 with and without the Q3 filter in Chromium.
**Re-review at 8781172:** PlayByPlayTab constructs all rows before the period filter. The regression checks the gain on both sides of the filter.

### 42o/F-21 [P1] closed - Partial play history becomes fabricated full-game statistics

**File:** frontend/src/live/lib/flow.js:64-108, frontend/src/live/lib/pbp.js:260-272 and frontend/src/live/lib/scoring.js:43-50
**Found:** 2026-12-23 by /audit (scope: current; lens: quality)
**Why it matters:** The adapter accepts a first response with just ThirdQuarter. A normalized play at Q3 08:00 with a cumulative 45-42 gave gameFlow two runs of 45 and 42, 1,320 seconds tied and two 1,320-second droughts. periodDividers credited all 45-42 points to Q3. With no ByQuarter values, reconcileBox also assigned the entire score to Q3. Rotations likewise credits starters from tip-off with only late plays. These results hide missing history.
**Suggested fix:** Preserve the reported cumulative score. Treat the first trustworthy score after a gap as a baseline and omit unsupported run, elapsed-time, period and lineup figures. Only infer a period difference when the other required periods are known. Exercise a Q3-only feed and missing quarter rows, then verify recovery with complete data.
**Resolution:** Gap detection treats a late cumulative score as a baseline. Full-game stats and rotations wait for history, while quarter totals require prior values. Client and browser checks covered partial Q3 data and recovery.
**Re-review at 8781172:** The offline client test confirmed the Q3-only regression and recovery. F-25 and F-27 cover distinct cases with known early plays.

### 42o/F-22 [P1] closed - Missing timeout counts are displayed as zero

**File:** backend/src/live/adapters.ts:129
**Found:** 2026-12-23 by /audit (scope: current; lens: quality)
**Why it matters:** Normalizing a valid Header without TimeoutsA or TimeoutsB yielded [0, 0]. Overview uses these values when play-by-play is unavailable and Team comparison uses them for Timeouts taken. Users cannot distinguish missing data from a reported zero.
**Suggested fix:** Preserve absent and invalid timeout counts as null in the adapter, Header type and storage round trip. The existing columns allow null. Cover absent counts alongside an explicit zero.
**Resolution:** The adapter and storage types preserve missing and invalid counts as null. The storage check passed with absent values, invalid input and a reported zero.
**Re-review at 8781172:** The offline storage round trip confirmed absent, negative and explicitly zero counts. Reviewed the nullable fields and display fallbacks.

### 42o/F-23 [P1] closed - Ordinary browser tests can activate the real collector

**File:** LIVE_READINESS.md:30-35 and frontend/playwright.config.js:6-34
**Found:** 2026-12-23 by /audit (scope: current; lens: tests)
**Why it matters:** The documented focused and full commands include responsive.spec.js, which opens current Home and Games using the actual clock and local schedule. With a visible eligible card, useFixtureScores starts an HTTP request. The default Playwright setup supplies no Live route interception. A local database still uses the real fetch in LiveSession for the official schedule and game feeds. Checking the database target alone cannot isolate these runs. This is a reachable code path, with no assertion that prior runs actually contacted a feed.
**Suggested fix:** Make the documented browser runs deny real live requests by default, including ordinary pages and reused servers. Preserve per-test synthetic responses and the passive collection and retired-path checks. Verify with an eligible fixture and a controlled upstream counter that no real work can start.
**Resolution:** Browser tests now opt out of all three demand paths with a request header. The API check verified zero catalog, restore and session work against an eligible fixture. Four browser cases passed on reused servers.
**Re-review at 8781172:** All three demand paths check the Playwright marker before hub.read. Reviewed browser assertions and simulated API counters.

### 42o/F-24 [P2] closed - Score-only changes have no live announcement on the main board

**File:** frontend/src/live/LiveMatch.jsx:44-64
**Found:** 2026-12-23 by /audit (scope: current; lens: quality)
**Why it matters:** The status regions contain the phase and delay notice. A correction from 23-18 to 22-18 during the same phase changes only a strong element outside them. Someone following the open game with a screen reader has no automatic score update on the default Dashboard.
**Suggested fix:** Announce meaningful score changes in one polite, atomic region on the open game. Keep ticking clock text outside it and avoid duplicate announcements from the pinned board. Add a check for a score correction and a clock-only change.
**Resolution:** The large scoreboard announces only the changing score in a polite atomic region. Tests confirmed the score correction and a clock-only change. No screen reader session was run.
**Re-review at 8781172:** The main score region excludes the clock. Verified the pinned score and cards do not duplicate the announcement and inspected the clock-only regression.

### 42o/F-25 [P1] closed - Missing quarter scores become 0-0 or a quarter win

**File:** frontend/src/live/components/GameFlowTab.jsx:246 and frontend/src/live/lib/comparison.js:115-118
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The adapter allows a valid box score without ByQuarter. With Q1 and Q2 plays reporting 2-0 and 2-3, the rendered Lead tracker showed 0-0 for both periods. Adding only the home team's Q1 value made Team comparison award it 1 of 1 quarters. The missing away score counted as a reported zero. The Q3-only test hides the entire chart.
**Suggested fix:** Require both period values to be known before displaying a pair or counting a win. Show unavailable when there are no comparable periods. Cover absent, one-sided, explicit zero and recovered quarter scores with continuous play history.
**Resolution:** The tracker and win counts require two reported values. Client and Chromium checks covered missing, one-sided, zero and restored period scores.
**Re-review at 6bb2069:** The client check passed for missing, one-sided and explicit zero scores. The lead tracker uses periodScore, and quartersWon excludes incomplete pairs. Checked the browser assertions for recovery.

### 42o/F-26 [P1] closed - Missing player and team performance ratings become zero

**File:** backend/src/live/adapters.ts:51
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The adapter uses num for Valuation. In an offline render using the project's team fixture and a player with minutes but no Valuation, Box score showed PIR 0 and Team comparison showed PIR 0 for both teams. A real zero and a negative rating are valid. Storage also persists the invented zero.
**Suggested fix:** Validate signed integer ratings before accepting a box score. A missing or invalid rating can use the existing incomplete-response path to retain the previous valid box score and indicate delay. Test absent, blank, malformed, negative and explicit zero player and total ratings.
**Resolution:** Validate signed player and team PIR before accepting a box score. Collector checks confirmed missing and malformed ratings retain the prior box score, while negative and zero values pass.
**Re-review at 6bb2069:** The offline collector check verified that invalid player and team ratings cannot replace the previous box score. The same parser accepts negative and zero values for both.

### 42o/F-27 [P1] closed - A final Header stretches stale early plays to the final buzzer

**File:** frontend/src/live/lib/flow.js:41-51, frontend/src/live/lib/rotations.js:38-41 and frontend/src/live/LiveAnalysis.jsx:62
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** Failure preserves the last play feed independently of Header. With a 2-0 play at Q1 09:45, then a failed play refresh and an 80-78 final Header, historyGaps reported no gaps. The offline calculation credited the home team with a 2,385-second lead, the away team with a 2,400-second drought and the starting five with 2,400 seconds together. The delay notice still leaves those unsupported statistics on screen.
**Suggested fix:** Check that play history reaches the end of the game before extending the final span. Show only supported history or withhold full-game figures and rotations while the end is missing. Keep the final score visible. Cover an early stale feed, a later final Header and recovery with the full timeline.
**Resolution:** Final game analysis requires play history through the buzzer and a matching score. Client and Chromium checks verified early play expiry, withheld game flow and rotations, and recovery with the full timeline.
**Re-review at 6bb2069:** The client check kept an early Q1 feed at 15 seconds and withheld final flow and rotations. LiveAnalysis checks the final score as well as the last play. Reviewed the recovery regression for a matching completed game.

### 42o/F-28 [P1] closed - A free throw can receive the points from an earlier basket

**File:** backend/src/live/adapters.ts:80, frontend/src/live/lib/scoring.js:16 and frontend/src/live/lib/pbp.js:217,274
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The adapter clears the running score at each new period. A made basket with no reported score leaves it unknown, but historyGaps skips that play. In an offline render with Q1 ending 2-0, a Q2 opening made two without a score showed a 0-0 quarter and 2-0 cumulative score. The following made free throw reporting 5-0 rendered as +3. The game flow also missed the two. The adapter documents missing scores on made baskets in real recordings.
**Suggested fix:** Derive the basket only with a reliable baseline and team. Otherwise mark the missing score as a gap, clear the period and running totals that depend on it and treat the next reported score as a baseline. Test the made two followed by a free throw across a period boundary and recovery when the missing score arrives.
**Resolution:** A made shot missing its running score breaks the sequence until a new baseline arrives. Offline client checks covered Q2 opening scores, a subsequent free throw, the next gain and full recovery after correction.
**Re-review at ae38460:** Normalized a Q2 opening two with no score followed by a 5-0 free throw. The rendered row had no gain, and the period points were unavailable. Supplying the two's score restored +2 and +1. F-34 covers a different input where the earlier play itself is absent.

### 42o/F-29 [P1] closed - An empty play list overrides reported timeout counts

**File:** frontend/src/live/components/OverviewTab.jsx:320,404
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** A valid PlaybyPlay response can have ActualQuarter 3 and an empty ThirdQuarter. The normalized object is truthy. With a 50-45 Q3 Header reporting two and one timeouts, an offline Overview render showed both teams taking zero timeouts in both halves. The same case hides missing Header counts behind those zeroes. This is a distinct path from the nullable Header fields repaired in F-22.
**Suggested fix:** Only derive breakdowns from available plays. Fall back to the reported totals or unavailable when the play list is empty. Exercise a midgame empty list with positive, zero and missing counts, followed by populated plays. Check filtered free throws in ShootingTab.jsx:210 for the same empty-list assumption.
**Resolution:** Empty play lists retain Header timeout counts. Chromium verified positive, zero and missing counts, unavailable filtered free throws and recovery of both breakdowns.
**Re-review at ae38460:** An offline Overview render with an empty Q3 list retained 2 and 1, then 0 and a dash. Shooting checks the length of the play list before computing filtered free throws.

### 42o/F-30 [P1] closed - An unnamed shooter inflates the team's field goals

**File:** frontend/src/live/lib/shots.js:37,50-53 and frontend/src/live/components/ShootingTab.jsx:86
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The Points adapter accepts a shot with no PLAYER and normalizes its name to an empty string. The shooter list groups that name, then the selection treats it as all players. With one named make and one unnamed make for the same team, an offline render showed 3/3 under All players, 2/2 on a blank row and 1/1 for the named player.
**Suggested fix:** Distinguish the all-player selection from an unknown shooter or leave unattributed shots out of individual rows and compute team totals directly from team shots. Preserve both shots in the team total. Test the total, period and player choices with both records.
**Resolution:** Team totals count field goals directly and only named shooters get individual rows. Chromium verified two makes with one unknown shooter and checked the period and player choices.
**Re-review at ae38460:** The offline shot helpers counted two makes in two attempts, including one unnamed Q2 make. Only the named player appeared with one make in one attempt. Reviewed the team, period and player control assertions.

### 42o/F-31 [P2] closed - Overview labels cumulative team fouls as period fouls

**File:** frontend/src/live/components/OverviewTab.jsx:324 and frontend/src/live/lib/quarters.js:45-56
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The project documents Header FoultsA/B as whole-game totals. Overview attaches "this period" to those fields directly. A Q3 offline render with Header totals 13 and 12 showed 13 and 12 fouls this period.
**Suggested fix:** Label the existing counts as game totals. If a period breakdown is needed, use periodFouls only when the period and its play history are known.
**Resolution:** Overview identifies cumulative Header fouls as totals. Chromium checked 13 and 12 in Q3.
**Re-review at ae38460:** An offline Q3 Overview render showed "13 total" and "12 total".

### 42o/F-32 [P1] closed - A missing play clock invents an unanswered run and time leading

**File:** backend/src/live/adapters.ts:188 and frontend/src/live/lib/flow.js:87-89
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** A play without MARKERTIME keeps its score. Game flow skips it entirely, then attributes both sides' changes to the next timed play. Normalizing Q1 scores of 2-0 at 09:52, 2-2 without a clock and 5-2 at 09:30 gave zero gaps, a 5-0 home run and 22 seconds ahead. The equalizer rules out that run. Restoring 09:40 for the tie yielded a 3-0 run and 12 seconds ahead.
**Suggested fix:** Preserve the score sequence for play-by-play. Withhold unsupported timed analysis when a scoring change lacks a usable clock, including substitution timing for rotations when relevant. Test an untimed equalizer and recovery after its time is supplied.
**Resolution:** Timed analyses require valid scoring clocks, and rotations also require substitution times. The client test reproduced the untimed tie and verified a 3-0 run and 12 seconds ahead after correction. Chromium verified recovery of both tabs.
**Re-review at ffda5f0:** The offline client check withheld timed analysis for absent, malformed and out-of-range clocks, retained the sequence of gains and recovered the 3-0 run and 12-second lead. A missing substitution time withheld only rotations.

### 42o/F-33 [P1] closed - Missing Header codes put both teams' plays in the away column

**File:** frontend/src/live/components/PbpRow.jsx:36,122-123 and frontend/src/live/components/PlayByPlayTab.jsx:74
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** Header and play-by-play arrive independently. Any nonempty club code other than Header's home code is styled and positioned as away. Offline React rendering of three normalized home, away and home baskets returned away for all three, both without a Header and with the project's valid code-less Header fixture. Supplying both codes restored the correct sides. On desktop the away column and away score are emphasized even for a home make.
**Suggested fix:** Match both sides explicitly. Use the fixture's known club codes when Header lacks them or display unmatched events neutrally with their club code. Cover a missing Header, absent codes and recovery with both teams present.
**Resolution:** Play-by-play matches each side by permanent club code, with fixture fallback and neutral unmatched events. Chromium checked an absent Header, empty codes, a different TV label, team filtering, recovery and an unknown club.
**Re-review at ffda5f0:** Traced the fixture fallback through LiveAnalysis and PlayByPlayTab into PbpRow. The component requires an explicit match for either side. Reviewed the browser regression assertions for team filters, restored Header codes and neutral unknown clubs.

### 42o/F-34 [P1] closed - A missing play lets an impossible gain pass as a single free throw

**File:** frontend/src/live/lib/scoring.js:6-23 and frontend/src/live/lib/pbp.js:216-220
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The gap check accepts any one-sided gain up to three points. When the earlier basket is wholly absent, there is no unscored row to trigger the F-28 guard. Normalizing a Q1 two at 2-0 followed by a Q2 made free throw at 5-0 gave zero gaps. The rendered free throw displayed +3 and a 5-0 run. Inserting the omitted made two at 4-0 changed the free throw to +1.
**Suggested fix:** Compare a known made shot's reported gain with its point value. Treat incompatible changes as a fresh baseline, keep the cumulative score and suppress unsupported badges and history. Test the missing row and its later insertion.
**Resolution:** Known makes require the expected point gain. The client and Chromium checks kept 5-0 visible, suppressed the spurious gain and run, then restored the free throw at +1 after inserting the omitted two.
**Re-review at ffda5f0:** The offline client check preserved the cumulative 5-0 score and suppressed the gain, run and unsupported period points. Inserting the missing two restored +1 and the full five-point run.

### 42o/F-35 [P1] closed - An end-of-game play can turn an earlier break score into the final result

**File:** backend/src/live/state.ts:21-22, backend/src/live/collector.ts:189-195 and backend/src/live/hub.ts:23
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** In an offline Collector run with continuous full demand, Header reported 61-57 at the third-quarter break (Live false, GameTime 30:00). Later Header requests failed with 503. When PlaybyPlay reported 79-82 followed by EG, the retained break Header became Final 61-57, reversing the winner. The collector started its correction deadline and stopped ten minutes later with that same score. The hub suppresses the delay flag for a finished final.
**Suggested fix:** Keep a stale break Header provisional when play-by-play ends. Require Header evidence that supports a final before confirming its score and starting the correction deadline. Exercise the failed refresh, conflicting end score, recovery with a valid final Header and the missing-final limit.
**Resolution:** An end-of-game play leaves a retained break score provisional until a non-live, untied Header confirms regulation has been played. The offline collector test reproduced the early final before the fix and verified 503 handling, recovery from 61-57 to 79-82, correction expiry, invalid elapsed times and the missing-final cutoff.
**Re-review at 9d2e4e5:** The collector checks passed for recovery and both deadlines. A separate offline observation sequence kept 61-57 provisional through a failed Header and an end play at 79-82. A valid 40:00 Header confirmed 79-82 and a later tie withdrew the final.

### 42o/F-36 [P1] closed - Missing team minutes produce zero usage for active players

**File:** frontend/src/live/lib/boxstats.js:12-14,116-119 and frontend/src/live/components/BoxScoreTab.jsx:50
**Found:** 2026-12-23 by /audit independent (scope: current, lenses: quality, tests)
**Why it matters:** The adapter accepts a team total without Minutes and preserves the missing marker. The usage calculation converts it to zero. In an offline React render of the normalized Advanced box score, a player with 05:00 and two of the team's ten attempts showed USG% 0.0. Supplying only the missing team minutes (25:00) changed that value to 20.0. The screen cannot distinguish unavailable usage from a real zero.
**Suggested fix:** Require usable positive team and player minutes before computing usage. Preserve the dash when the minutes are unavailable and keep genuine zero usage for a player with no possessions. Cover both cases and recovery after a corrected total.
**Resolution:** Usage now needs valid positive minutes for both the team and player. Chromium reproduced the false 0.0 before the fix, then verified unavailable minutes, a corrected 20.0 and a genuine 0.0 for no possessions.
**Re-review at 9d2e4e5:** Passed normalized box scores to the usage calculation offline. Missing, zero and malformed minutes on either side gave a dash. Correcting the team total to 25:00 gave 20.0 for the active player and 0.0 with no possessions. Checked the Advanced table and its browser assertions.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 9d2e4e547616b5b1c18057c6979c238dacb2a980
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** master
**Spec hash:** 9400d76b256e3729952c949f499cfbcd5e7e82889b6edc597e418a566ef1dec5
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-23T17:11:18.221Z
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-23T17:16:52.535Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base master HEAD`, `git status --short -uall` and `Get-FileHash -Algorithm SHA256 blueprint/context/current-feature.md` passed.
- `git diff --check 0b85fddda82381c688ad87af3559d3a86df85658..HEAD` passed.
- Backend `node node_modules/typescript/bin/tsc --noEmit` and frontend `node node_modules/eslint/bin/eslint.js` with the changed JS, JSX and MJS paths passed.
- `node frontend/scripts/check-live-client.mjs` passed.
- Backend `node --import tsx scripts/check-live-foundations.ts`, `node --import tsx scripts/check-live-collector.ts` and `node --import tsx scripts/check-live-storage.ts` passed offline with scratch database access disabled.
- Offline Node probes confirmed the final and usage repairs, and measured the chart enumeration in F-37. Source and existing bundle searches found no remaining production demo or developer controls.

## Evidence

- Reviewed the 154-file delta from the recorded master merge base through the target on feature/cutover. Scope included the active spec, plans and 42a-42n history, README, readiness guide, Render configuration, backend examples, API, collector, storage, SQL and journal, frontend navigation, fixtures, game routes, all Live views and analysis helpers, browser configuration, tests and verification scripts.
- Checked request validation, origin and cache isolation, bounded demand, lease and write fencing, idle shutdown, stream revisions, publication, corrections, internal navigation, missing values, keyboard support and test isolation against project standards. Excluded review evidence from the product delta, dependencies, caches and generated builds from source review.
- The offline collector kept the break score provisional until the final Header. Normalized box scores distinguished invalid minutes, 20.0 usage and a genuine 0.0. The client checks covered corrections, gaps, reconnects, visibility and passive demand. Reviewed the Playwright assertions and the local evidence recorded in LIVE_READINESS.md.

## Findings

- F-35 and F-36 closed after re-review. No P0 or P1 remains open or fixed.
- F-37 (P2) and F-38 (P3) opened. Address the chart bound before the unused helpers. The pre-existing F-15 default-round fallback remains open.

## Remaining risk

- Offline review excluded a new `npm run build`, `node --import tsx scripts/check-live-api.ts` and its `--built` run, the PostgreSQL mode of the storage script, focused Playwright and `npm run test:browser`. The existing assets and recorded runs provide supporting evidence only. No project Verify or unit test command exists.
- The latest full run in LIVE_READINESS.md reports three pre-existing player-career layout failures. The direct published-game test in live-native.spec.js:453 skips if there are no published reports. No focused or placeholder cases were found.
- Public edge behavior, real feeds, hosted handover, game-night resource use and screen reader behavior remain unverified. This receipt covers local code review only.
