# Fix: Reduce page load waterfalls

**Type:** Fix
**Status:** verified
**Branch:** fix/reduce-page-load-waterfalls
**Integration branch:** live

Batch 9 covers PERF-08 in the root `findings.md`. The frontend at local `live` (`5fa2ca6`) matches the final-game-stats branch (`ee30b51`). Start from local `live` once the active fix is complete.

## The problem

Cold visits wait for several responses in sequence. I held individual responses in fresh Chromium sessions against the local database with live updates disabled. These are observed request dependencies. The report's percentage improvement is unverified.

| Visit | What had to finish before the next request started |
|---|---|
| All four routes below | The season catalog finished before the browser requested the page module. |
| `/2025/players/003733` | Player detail held up phases, registrations and games. Phases then held up season stats and the leaderboard. |
| `/2025/teams/OLY` | Team detail held up phases and games. Phases then held up standings and stats. |
| `/2025/standings` | Phases held up official standings, which held up advanced stats, results and race. |
| `/2025/games/1` | Game detail held up box score, play-by-play, advanced stats and team flow. On `/2019/games/300` the wait correctly prevented all four requests for a cancelled fixture. |

## The fix

Start independent work as soon as its inputs are known. Keep the existing React Query keys, deduplication, freshness, API contracts and visible loading, error, retry and empty states. No backend changes, global cache changes, new dependencies or Home aggregation (PERF-09).

## Build steps

- [x] **Start the matching page import at boot** in `frontend/src/App.jsx`. Share the loaders with `React.lazy`, following Dashboard. Cover season index, named pages, list/detail paths, readable slugs, trailing slashes, legacy season prefixes and redirect aliases. Preserve root/default-season handling, query strings, hashes and chunk failure recovery. Keep catalog validation in `season/SeasonLayout.jsx`. *Done when:* holding `/api/seasons` shows the selected module downloading, no unrelated page modules and no season page API calls. Unsupported seasons still make no page calls. Privacy and unknown routes trigger no season preload.
- [x] **Overlap profile reads** in `players/PlayerPage.jsx` and `teams/TeamPage.jsx`. Start phases with identity, plus player registrations and the games already needed by that section. Player games apply only to Overview, Games and Shooting. Keep identity and validated phase requirements for dependent stats, section guards for expensive queries and the existing phase fallback. Avoid speculative child reads for malformed keys and repeated 4xx requests for unknown IDs. *Done when:* holding either identity response shows the independent reads in flight. Both response orders preserve canonical URLs, phase selection, 404s and back links without duplicate reads.
- [x] **Separate request eligibility from rendering** in `standings/StandingsPage.jsx`. Once `usePhaseParam` resolves a table phase, start the applicable requests below alongside official standings. Fetch grouped rounds early when the format confirms multiple groups. Retain row-based fallback when format information is missing. Keep official rows authoritative for rendering, group selection and qualification. *Done when:* holding official RS standings shows the selected mode's requests in flight. No extras run for missing phases or knockout stages without a table, including `/2025/standings?phase=PO`.
- [x] **Overlap confirmed game reads** in `games/GameDetailPage.jsx` for an in-app visit from Fixtures. Use a fresh cached fixture with matching season, game code and explicit `played === true`. A navigation hint may locate that entry. Never infer play from the year, a score, a live final or router state alone. Keep the full report authoritative and preserve the existing published-result, preview, live connection and refresh logic. *Done when:* opening a confirmed played fixture with no cached detail starts the four Overview reads while detail is held. A cold direct visit without proof waits for detail. Unplayed, postponed, cancelled and preview games request no stats. Other tabs retain their existing request sets.
- [x] **Add Playwright regression coverage** under `frontend/e2e/` and record before/after evidence here. *Done when:* tests prove the ordering and exclusions below without fixed sleeps or elapsed-time thresholds.
- [x] **Repair F-43 and F-44** in the profile guards and page preloader. *Done when:* extracted keys over 128 characters start no child reads, 400 and 404 stop child retries, and preloads agree with React Router on encoded and empty segments.

| Standings mode | Requests alongside official standings |
|---|---|
| Table | Advanced stats, results and race. Add game flow only for `view=flow`. |
| Advanced | Advanced stats only, with the selected scope and round. |
| Race | Race only. |

## Verify

1. Before browser runs, confirm `/api/health` reports `"target":"local"`. Use fresh contexts and `X-Disable-Live: 1` for ordering tests. Hold each prerequisite response, observe request starts, release it and assert final content and request counts. Check the built app's module requests separately from Vite dev traffic.
2. Repeat the baseline visits. Cover list versus detail, an alias, unsupported `/1999/games/1`, catalog failure/retry, invalid phase fallback with a readable slug, missing identities, a grouped phase, optional versus official standings failure and a phase switch with an old response pending.
3. Compare Fixtures navigation with direct game entry. Test a stale or mismatched fixture, a non-Overview tab, the cancelled 2019 game and live publication. Verify no duplicate stats after detail resolves and no premature live connection or stale result on screen.
4. Run root `npm run build`, lint changed frontend files and run the new spec with `season-catalog-refresh.spec.js`, `readable-addresses.spec.js`, `phase-links.spec.js`, `grouped-standings.spec.js`, `game-overview.spec.js`, `cancelled-season.spec.js` and `live-native.spec.js`. Shared routing touches every season page, so run `npm run test:browser` in `frontend` against local data. Record any failures and the observed request order and counts for review.

## Evidence

`frontend/e2e/load-order.spec.js` holds one response at a time and records what else has started. Local data, live updates disabled, 2026-12-31.

| Held response | Before (`5fa2ca6`) | After |
|---|---|---|
| `/api/seasons` | No page module requested (Home only, from its existing preload) | Exactly the matching page module, no season page calls |
| Player `003733` | Nothing | Phases, registrations and games. Season by season tab: phases and registrations |
| Team `OLY` | Nothing | Phases and games |
| Official standings, Table | Nothing | Advanced stats, results, race (and game flow for `view=flow`) |
| Official standings, Advanced / Race | Nothing | Advanced stats with the chosen scope and round / race only |
| Official standings, 2012 Top 16 | Nothing | Also the rounds. Without the format, rounds wait for the rows |
| Report of a game listed as played | Nothing | Box score, play-by-play, advanced, team flow. Shooting tab: box score and shots |
| Report on a direct visit, or a stale, other-season or postponed row | Nothing | Nothing (unchanged) |

- Every early read runs once: none repeats after the held response arrives. An unknown player or team asks for each child read once, with no retries, and keeps its address. A malformed key asks for none.
- Built bundle, checked apart from Vite: with the catalog held, each baseline visit requests only its own page chunk. `/privacy` requests only its own. A page chunk that fails once still reloads and opens; one that keeps failing still reaches the error panel after one reload.
- An unsupported season (`/1999/games/1`) downloads the game page's code but makes no page calls.

### Initial checks

- Root `npm run build` and ESLint on the changed files pass. `load-order.spec.js`: 37 of 37.
- Full browser suite (712 tests, two shards at once): 697 passed, 15 failed. Rerun alone, 7 of the 15 passed (waits that ran out under load).
- The other 8 fail with identical errors on the old source, so they predate this fix: `all-seasons` 2026 Standings and Games (`waitForLoadState` timeout), `compare:321`, `excluded-season:97`, `grouped-pages:77`, `grouped-thirty-two:87`, `:143` and `:157`, `progressive-disclosure:16`.

### F-43 and F-44 verification

- Before the repairs, the six focused cases reproduced unwanted reads, retries or incorrect preloads. The updated checks passed for both profile types and both route cases.
- Root `npm run build` and ESLint on all seven changed frontend files passed. On the local database 85 of 85 Playwright tests passed with three workers, including all 40 load-order tests, season catalog refresh, readable addresses, phase links, grouped standings, game overview, cancelled season and `live-native.spec.js:1239`. The full-suite figures above are from before the repairs.
- In the built app, holding the catalog showed exactly the expected page module on each of the 20 season routes including redirects, plus `/2025/%74eams/OLY`. Both double-slash paths and `/2025/compare%2Fhead-to-head` showed Page not found without a season page module or catalog request.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":9402,"specSha256":"f052904cace9fd04a95ec9712368ba194ab7d1554a764476699d47cb21f7e660","branch":"refs/heads/fix/reduce-page-load-waterfalls","head":"5fa2ca604747a9e3809a6eec26b87853a3211250","baseRef":"refs/heads/live","baseCommit":"5fa2ca604747a9e3809a6eec26b87853a3211250","sourceTree":"0d90ed9e0d5852420ce340b9ddcdebcd934fa38f","absentOptional":[]} -->

## Findings

### reduce-page-load-waterfalls/F-43 [P2] closed - Overlong profile keys trigger repeated child requests

**File:** frontend/src/lib/profileReads.js:4-7, backend/src/routes/seasons.ts:116-117, frontend/e2e/load-order.spec.js:138
**Found:** 2026-12-31 by /audit (scope: current, lenses: performance, tests)
**Why it matters:** The API accepts at most 128 alphanumeric characters. The new client guard has no length limit and its retry predicate retries HTTP 400. With 129 A characters as the key in a fresh local Chromium visit to /2025/players/, both registrations and games returned 400 four times each. The same key under /2025/teams/ produced four games requests returning 400. Both pages also requested phases. The malformed-key test covers only an underscore.
**Suggested fix:** Match the API limit on the extracted uppercase key with `/^[A-Z0-9]{1,128}$/`. Exclude 400 and 404 from child retries while retaining transient failure retries. Cover 128 and 129 characters for both profiles, checking that overlong keys request no phases, registrations or games even after advancing the retry clock.
**Resolution:** Re-reviewed the guard and both profile callers against the API limit. A fresh Chromium visit with a 129-character key on each page made no phase, registration or game requests over nine seconds. The team page kept its normal format read. The 128-character, 400, 404 and transient 503 retry cases passed in the 85-test local run.

### reduce-page-load-waterfalls/F-44 [P3] closed - The preload matcher collapses empty path segments that the router rejects

**File:** frontend/src/App.jsx:49-53, frontend/e2e/load-order.spec.js:70
**Found:** 2026-12-31 by /audit (scope: current, lenses: quality, performance, tests)
**Why it matters:** In local Chromium, /2025//games/1 downloaded GameDetailPage and /2025/players//003733 downloaded PlayerPage. Both showed Page not found and made no catalog request. Filtering out every empty segment turns these unknown routes into valid preload targets. The reverse also happens for /2025/%74eams/OLY, which opened Olympiacos but downloaded TeamPage only after catalog release.
**Suggested fix:** Match the preload path with the router's segment rules. Preserve internal empty segments, allow trailing slashes and recognize encoded route names without treating an encoded slash as a separator. Extend the page-code tests with a double slash and an encoded route name.
**Resolution:** Re-reviewed the shared season routes and matchRoutes in App.jsx. In the rebuilt production app, /2025/%74eams/OLY and /2025/teams/OLY/ requested only TeamPage while the catalog was pending. Both double-slash paths and /2025/compare%2Fhead-to-head showed Page not found with no catalog or season module requests. The matching Playwright regressions passed.
