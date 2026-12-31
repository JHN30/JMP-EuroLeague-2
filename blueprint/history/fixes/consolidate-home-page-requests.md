# Fix: Consolidate Home page requests

**Type:** Fix
**Status:** verified
**Branch:** fix/consolidate-home-page-requests
**Integration branch:** live

Batch 10 covers PERF-09 in the root `findings.md`. Start from local `live` at `4fccd6d`. [Batch 9](../history/fixes/reduce-page-load-waterfalls.md) already overlaps the page import with season validation.

## The problem

Home loads the schedule, latest scores and format separately, then asks for round details, results and highs. Hot right now requests the latest played game a second time to find its phase. Grouped seasons can fetch regular-season totals before switching to the actual table stage.

Fresh Chromium contexts against the local database with `X-Disable-Live: 1` produced these counts. Count all initial API GETs through settled widgets, including catalog and default-season lookups. Bytes are decoded JSON bodies. These are request baselines, not measured speedups.

| Entry | GETs now | Decoded bytes | Maximum GETs after a successful cold load |
|---|---:|---:|---:|
| `/` redirecting to 2026 | 13 | 228,963 | 3 |
| `/2026/home` active | 14 | 232,297 | 4 |
| `/2025/home` completed | 13 | 130,446 | 4 |
| `/2019/home` cancelled | 12 | 105,695 | 4 |
| `/2012/home` grouped | 16 | 129,846 | 5 |

## The fix

Serve the initial widget data in one cached `GET /api/seasons/:seasonCode/home`. Keep the existing catalog and default-season guards. Start the RS standings race alongside Home so Latest scores can render while history is slow, as required by `home-layout.spec.js`. A grouped table may need one additional race for its stage. Keep live scores, confirmed finals, clocks and SSE outside the cached response.

### Response contract

Use the same data and ordering as the existing routes. Identify each phase and round explicitly where needed. Return a section once even when several widgets use it.

| Section | Required behavior |
|---|---|
| Schedule and scores | First 10 scheduled games ascending and latest 10 played descending with `cards=true` on played games. Preserve pagination, TV codes, crests, top scorers and overtime. |
| Upcoming games | For the first scheduled game include its whole phase/round fixture list in ascending order, limit 100, and non-RS round names when applicable. Include RS results for last meetings and venue records only with a schedule. Skip these reads when empty. |
| Standings and KPIs | Include format, latest RS summary and the distinct summary stage if different. Follow `summaryTableStage` in `frontend/src/lib/seasonFormat.js`. Only that selected stage needs league team stats, including overtime. |
| Round in review | Match `finishedRound` in `RoundInReview.jsx`. Use the latest played round, subtracting one only when the next game has the same phase and round. Skip absent or nonpositive rounds. Preserve phase membership, round labels, highs and portraits. Share round lists by phase. |
| Hot right now | Derive phase from the first played card, defaulting to RS. Return five-game highlights. Fall back to RS only if the non-RS phase has no eligible players. Preserve the actual form phase, titles and links. |

## Build steps

- [x] **Add the season endpoint** in `backend/src/routes/seasons.ts`. Use `allowQuery()`, `requestedSeason` and existing typed readers. Overlap independent reads, start dependent reads as their inputs resolve and reuse identical work. Avoid internal HTTP calls or new caches. *Done when:* both year and E-prefixed addresses return equivalent data, invalid requests retain standard errors, and the existing response cache compresses and shares successful fills by season.
- [x] **Connect the dashboard** through `frontend/src/lib/api.js` and `frontend/src/dashboard/homeQueries.js`. Keep existing widget skeletons and consume the composite before individual reads can start. Only seed shared React Query keys with complete, equivalent shapes. Preserve newer or in-flight data and the original freshness time on reuse. *Done when:* the table limits hold, no extra phase probe or individual widget requests follow success, and switching seasons or returning from another page shows the correct data.
- [x] **Preserve failure isolation and live behavior.** On a failed aggregate, promptly fall back to the existing widget queries without repeated aggregate attempts. Never cache a transient failure as a successful empty section. Keep already visible content on refresh, independent retries and the existing live overlay. *Done when:* held race data leaves scores visible, a failed scoring request can be retried without losing other cards, and an old season's late response cannot replace the selected season.
- [x] **Prove parity and cost.** Add focused Playwright API and browser tests. Update affected Home and live fixtures to intercept the new route on the success path, keeping explicit fallback tests. *Done when:* the checks below pass and the measured before/after results and any remaining failures are recorded here.
- [x] **Repair F-43, F-44 and F-45.** *Done when:* Home skips phase-specific reads outside the season format, each missing list triggers only its own fallback and an isolated cold burst proves one route execution for all callers.
- [x] **Isolate the gzip tests (F-46).** *Done when:* Running the Home router and cache fill specs in one worker counts one compression per cold fill and still simulates a failed compression for gzip-only callers.

## Verify

1. Confirm `/api/health` reports `"target":"local"` before any browser run. Compare each section with its existing endpoints for the seasons above. Cover a first round under way, a phase change, no games, a completed season with no schedule, a cancelled season and grouped Top 16. Check unsupported seasons, unexpected query parameters, gzip and plain responses, and concurrent cold requests.
2. Repeat the five visits in fresh contexts. Hold the composite and watch for duplicate reads, then release it and check final content and counts. Hold race separately. Compare decoded and transferred bytes, cold SQL work, time to first visible score and time to settled widgets under the same conditions. Investigate regressions before claiming an improvement.
3. Run root `npm run build`, lint changed frontend files and run the new specs plus `home-layout.spec.js`, `home-form-chart.spec.js`, `home-round-status.spec.js`, `season-status.spec.js`, `cancelled-season.spec.js`, `grouped-pages.spec.js`, `live-fixtures.spec.js` and `api-response-cache.spec.js`. Check mobile and desktop portraits, links, scores and schedule expansion. Separate any known baseline failures from new regressions.

Keep existing public routes, Batch 9 preloading, global cache policy and the database schema unchanged. Leave general request cancellation and freshness changes to PERF-10.

## Results (2026-12-31)

Median of three fresh Chromium contexts per address against a freshly started backend on the local database. Page code came from the Vite dev server, so compare the times with each other, not with production. "80 ms" adds that delay to every API request. "Sent" is the gzip body bytes from the API itself. Production also compresses at Cloudflare, so the saving there will differ.

| Entry | GETs | Decoded bytes | Sent bytes | SQL statements | First score, ms | First score at 80 ms | Settled at 80 ms |
|---|---|---|---|---|---|---|---|
| `/` | 13 → 3 | 228,963 → 228,351 | 73,765 → 32,645 | 33 → 30 | 1175 → 1054 | 1308 → 1077 | 1465 → 1077 |
| `/2026/home` | 14 → 4 | 232,297 → 231,685 | 77,099 → 35,979 | 33 → 30 | 1164 → 1033 | 1257 → 1087 | 1437 → 1087 |
| `/2025/home` | 13 → 4 | 130,446 → 129,862 | 44,464 → 20,465 | 30 → 27 | 1121 → 973 | 1255 → 1066 | 1352 → 1066 |
| `/2019/home` | 12 → 4 | 105,695 → 105,072 | 44,050 → 19,991 | 29 → 26 | 1116 → 1022 | 1258 → 1015 | 1334 → 1015 |
| `/2012/home` | 16 → 5 | 129,846 → 99,817 | 53,960 → 17,737 | 37 → 31 | 1200 → 904 | 1260 → 1074 | 1373 → 1074 |

- **Parity:** `home-request.spec.js` rebuilds the answer from the separate routes and compares it whole for 2026, 2025, 2019 and 2012, by year and E-prefixed address. A one-off run over temporary database views (nothing written) did the same for a first round under way, nothing played, no games, Play-In next, Final Four next, the Final Four under way and a Top 16 not yet started.
- **Checks:** root `npm run build` and lint of the changed frontend files pass. All listed specs, the new one and the other specs that open Home pass, except the four below.
- **Failures that were there before:** `grouped-pages.spec.js:77` and `grouped-thirty-two.spec.js:87`, `:143` and `:157`, on the Team and Compare pages. All four fail the same way on `4fccd6d`.
- **Trade-off:** the scores now wait for the slowest section of the combined answer, not only for their own query. The race stays separate.
- **Unchanged:** a focus refresh of an open Home still makes each widget's own request (PERF-10).

### Audit repairs

- The same simulated Top 16 rows now produce no TS round, highs or form reads for 2026 and valid TS data for 2012. All 27 local seasons passed a phase consistency check.
- On `/2026/home`, removing or nulling standings, rounds, form or team stats individually now costs five GETs, including just one fallback. The missing-list cases previously cost 14. Complete answers still meet all five request limits.
- `home-router.spec.js` holds the first season lookup until all three callers arrive. For both years it requires one lookup, one cache miss, two hits and identical decoded gzip and plain bodies. Both cases passed twice with one worker.
- Root `npm run build`, ESLint on 14 changed frontend files and 144 selected Playwright tests passed locally. The run covered Home, response caching, live fixtures, competition context, season status, cancellation and grouped seasons. The four previously documented Team and Compare failures were excluded from this run.
- After F-46, `npx --no-install playwright test home-router.spec.js response-cache-fill.spec.js --workers=1` passed all six cases in one worker. The failed-gzip pair and the four standalone cache cases passed as well. The same three-worker run that exposed the problem passed all 123 tests against the local database. Root `npm run build` and ESLint on all 15 changed frontend files passed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":10361,"specSha256":"97a0636689a62163a5255ccecea6abe78c084d0aed9e238990f24ca1cf34ca9d","branch":"refs/heads/fix/consolidate-home-page-requests","head":"4fccd6de56a968a020beb3308977f34d5df0fd88","baseRef":"refs/heads/live","baseCommit":"4fccd6de56a968a020beb3308977f34d5df0fd88","sourceTree":"a4f5bb283280887606ca3d2e1b500cd49feaba75","absentOptional":[]} -->

## Findings

### consolidate-home-page-requests/F-43 [P2] closed - Home can cache round and form data for a phase outside the season format

**File:** backend/src/routes/seasons.ts:1841-1843, 1866-1889
**Found:** 2026-12-31 by /audit (scope: current, lenses: quality, tests)
**Why it matters:** The individual routes check the season registry. Home checks round rows and uses the latest game's phase directly for form. In an isolated run of the built router with simulated E2026 Top 16 games and rounds, the individual games, rounds, highs and form routes all returned 404 PHASE_NOT_IN_SEASON. Home returned 200 with TS in all four sections and served it again as a cache HIT. This can seed the shared widget keys with data those routes reject. None of the 27 local seasons currently has this inconsistency.
**Suggested fix:** Reuse the format membership rule behind inSeasonFormat before starting dependent reads. Preserve the individual routes' phase and round checks. Omit ineligible sections and let their normal fallback handle them. Add a regression with out-of-format rows and a valid grouped TS season.
**Resolution:** Re-reviewed on 2026-12-31. Home and the individual routes share the season format check. Home also checks the recorded phases and rounds before reading round data. Both router cases passed again with the same TS rows. In 2026 the router skipped the invalid reads, while 2012 retained its TS data and RS form fallback. All 27 local seasons passed the earlier consistency check.

### consolidate-home-page-requests/F-44 [P2] closed - One missing list discards every usable Home section

**File:** frontend/src/dashboard/homeQueries.js:105-107, 140 and frontend/e2e/home-request.spec.js:125-131
**Found:** 2026-12-31 by /audit (scope: current, lenses: performance, tests)
**Why it matters:** In separate Chromium visits to /2026/home, omitting just form, rounds or standings from an otherwise successful response increased the request count from 4 to 14 each time. Calling map on the absent list throws and the catch converts the whole response into a failed request. The existing partial-response test covers only teamStats, which correctly costs one extra request.
**Suggested fix:** Treat each absent or null list as empty when building the query pairs. Retain all valid siblings. Extend the partial-response test to omit each list in turn and require just the matching individual read on the active-season fixture. Keep the full fallback for a failed aggregate.
**Resolution:** Re-reviewed on 2026-12-31. The three optional lists now default independently to empty arrays. All four partial-response cases passed again in Chromium. With form, rounds, standings or teamStats absent or null, the page made the normal four requests plus only the affected section's request. The failed aggregate and independent retry case also passed.

### consolidate-home-page-requests/F-45 [P3] closed - The Home concurrency test also passes on a fully warm cache

**File:** frontend/e2e/home-request.spec.js:51-56
**Found:** 2026-12-31 by /audit (scope: current, lens: tests)
**Why it matters:** The fixed 2018 URL and at-most-one MISS assertion allow three HITs, so a repeat run can skip cold request sharing entirely. An isolated cold burst through the built Home router worked correctly with one route run, one MISS, three HITs and identical decoded bodies. Repeating it warm produced only HITs.
**Suggested fix:** Keep this as a warm-compatible encoding check and use the existing response-cache-fill.spec.js isolation pattern for cold evidence. Hold the first Home read in a fresh cache, require one MISS and one execution, then compare every gzip and identity body. Avoid depending on test order or a cache expiry wait.
**Resolution:** Re-reviewed on 2026-12-31 after the F-46 repair. The running API test checks encoding parity. The separate router test holds the first season lookup until all three callers arrive and requires one lookup, one MISS, two HITs and identical decoded bodies. Both seasons passed three times with one worker alongside the gzip tests. An already warm cache cannot satisfy these checks.

### consolidate-home-page-requests/F-46 [P2] closed - Loading the Home router first breaks gzip tests in the same Playwright worker

**File:** frontend/e2e/home-router.spec.js:18-19, frontend/e2e/response-cache-fill.spec.js:30-37, backend/src/response-cache.ts:40
**Found:** 2026-12-31 by /audit (scope: current, lens: tests)
**Why it matters:** The new Home test loads response-cache.ts before the cache spec replaces zlib.gzip. The cached module retains the original function. The three-worker run failed at response-cache-fill.spec.js:102 with zero gzip calls counted instead of one. From frontend, `npx --no-install playwright test home-router.spec.js response-cache-fill.spec.js --workers=1` reproduced it. Selecting just the 2026 Home case and the failed-gzip case also bypassed the injected failure, producing 200 instead of 406 for all three gzip-only callers. All four cache tests passed alone.
**Suggested fix:** Give the gzip tests a fresh cache module under their stub, then restore the original module, gzip function and environment in teardown. Keep production code and assertions unchanged. Verify both specs together with one worker and repeat the three-worker run.
**Resolution:** Re-reviewed on 2026-12-31. The gzip spec loads a fresh cache module under its stub and restores the previous module entry, gzip function and environment in a finally block before serving requests. All 18 checks passed when the two specs ran together three times with one worker, including the compression count and simulated failure responses. The three-worker audit run passed all 103 selected Home, live fixture and cache tests.
