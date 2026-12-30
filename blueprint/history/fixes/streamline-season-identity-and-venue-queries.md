# Fix: Streamline season identity and venue queries

**Type:** Fix
**Status:** verified
**Branch:** fix/streamline-season-identity-and-venue-queries

Batch 8 finishes PERF-07 items 1 and 2 in the root `findings.md`, including the checks deferred in [Batch 4](../history/fixes/cache-player-advanced-ranks.md). Start from local `live` at `a0398ec`. [Batch 7](../history/fixes/reduce-repeated-season-statistics-queries.md) covered items 3 through 6.

## The problem

On response-cache misses, `backend/src/routes/seasons.ts` loads full records to check membership on 18 subroutes. The game detail route reads the same game twice. Both Advanced Leaders routes fetch registrations and clubs just to discard them.

Local E2025 SQL counts from the season router with the HTTP cache bypassed and season, teams and TV codes warm. Counts cover only the work named in each row.

| Read | Current work | Target |
|---|---|---|
| Photos for RS PER top 10 / RS cards | 2 statements each, discarding 11 / 70 registration rows | 1 image query each, 0 for no keys |
| Player `011981` membership | 3 statements including registrations with clubs and photos | 1 narrow check at most |
| Team `OLY` membership | 1 club query on each of 8 routes | 0 extra queries with teams warm |
| Game 1 detail including officials | 3 statements, 2 reading the game | 2 statements, 1 reading the game |
| Game 1 membership | 1 full game with 2 club joins per route, plus TV lookups when cold | At most 1 narrow game read, no joins or TV reads for the check |

## The fix

Keep the API, frontend, schema and response-cache policy unchanged. Use Drizzle and `catalogRead` under `backend/src/db/`. Keep competition, season and exact identity filters, validation order, error bodies and empty successes. Avoid new caches and speculative heavy reads for missing IDs.

- **Photos** (`season-identities.ts`). Extract the existing distinct person and image query into `getPlayerImages`. Preserve the first nonempty URL per key across phases and modes, missing photos and the empty-input shortcut. Have `getPlayerListDetails` call it alongside its registration query. Keep active-registration selection, crests and TV codes on list and detail responses.
- **Players** (`season-identities.ts`, `routes/seasons.ts`). On `registrations`, `games`, `shots` and `advanced`, reuse `playerScope` with the person key. Require a person whose referee flag is false or null and a role `J` registration in the season, even if inactive. On Advanced, combine or overlap the narrow check with `getPlayerStatsScopes` so they no longer run one after another. Preserve 404 for a missing player, RAPM and empty scopes for a valid player without rounds, and Batch 4's latest round and game counts on every miss. Keep full player detail and career reads intact.
- **Teams** (`season-identities.ts`, `routes/seasons.ts`). Use exact `clubCode` membership in the existing season-specific `getTeams` result for `roster`, `coaches`, `games`, `team-stats`, `players-advanced`, `advanced`, `lineups` and `shots`. Leave the cached list untouched. Keep `getTeamRef` and club details on the team page. Measure the first cold lookup separately because filling the team list can cost more than one club read.
- **Games** (`season-games.ts`, `routes/seasons.ts`). For `box-score`, `team-flow`, `lineups`, `play-by-play`, `shots` and `advanced`, a row containing just `roundNumber` suffices. A null round still identifies a game. Advanced uses it for thresholds and season-to-date values. Include venue fields only in the single game detail query, remove the separate venue read and overlap independent officials and TV lookups. Preserve `{ game, officials, venue }`, including zero capacity or attendance as null, strict boolean neutral and null venue when name, capacity and crowd are all absent. Keep shared list and game-log fields unchanged.

## Build steps

- [x] Capture baselines and streamline photos and player checks. *Done when:* both leader routes avoid the registration join, all four player guards avoid profile enrichment and the Advanced checks share one database round trip or run concurrently.
- [x] Replace team and game checks and fold venue into detail. *Done when:* all 14 routes meet the targets above and the detail responses match the baseline.
- [x] Add focused API regressions and record before/after evidence. *Done when:* all checks below pass and the measured SQL work and timings are documented here.
- [x] Give each player one fixed portrait and test an unplayed game (repairs `F-43` and `F-44`). *Done when:* the portrait no longer depends on PostgreSQL's plan or on who else is asked for, no portrait changes under the default plan, and the new test fails with a played-only round lookup.

## Verify

1. Confirm `/api/health` reports `target=local` before probes or tests. Compare identical requests against `a0398ec` and the branch, including the 18 subroutes, both leader routes and parent details. Compare status, JSON and error codes. Count SQL and rows separately from HTTP calls. Report cold and warm lookup costs on response-cache misses, with median timings over at least three runs. Keep HTTP hits separate.
2. Check E2025 RS `advanced/leaders?metric=per&scope=RS&limit=10`, RAPM, an empty page at `offset=900`, and `advanced/leaders/cards?scope=RS`. Compare portraits with the baseline, including traded `011981` on the player page. Check plain and extended Advanced, default and unavailable scopes, and `004093` (200 with no rounds). Verify an unknown player and a non-player. E2025 `players/000264/games?limit=0` returns 404 `PLAYER_NOT_FOUND`, while an invalid Advanced scope takes precedence and returns 400.
3. Exercise OLY plus missing and wrong-case codes. E2025 `teams/ZZZ/roster?limit=0` gives 404 and `teams/ZZZ/shots?phase=bad` gives 400. Check game 1, malformed `01` (400), missing `99999` (404), unplayed E2026 game 196 or an equivalent fixture (200, Advanced unavailable), and E2000 game 1 with empty play-by-play. Check venue and officials for E2025 games 1 and 404 and E2024 game 327. Use a focused fixture for null round and missing venue if needed.
4. Run `npm run build` at the root. From `frontend/`, run the new API spec and `npx playwright test api-response-cache.spec.js api-tv-codes.spec.js api-team-advanced.spec.js leaders.spec.js player-advanced-layout.spec.js compare-player-layout.spec.js team-club-details.spec.js game-overview.spec.js game-advanced-box-score.spec.js`. Check Advanced Leaders portraits, Player Compare ranks and the game header in the running app.

## Results

Measured 2026-12-30 on the local database, old code (`a0398ec`) against this branch, calling the season router without the response cache. SQL counts cover the whole route with season, teams and TV codes warm. Times are HTTP medians over nine runs in one process per version, so differences under about 1 ms are noise.

| E2025 request | SQL | Rows | Median ms |
| --- | --- | --- | --- |
| Advanced leaders, RS PER top 10 | 2 to 1 | 28 to 10 | 2.5 to 1.5 |
| Advanced leader cards, RS | 8 to 7 | 2,210 to 2,084 | 16.1 to 14.6 |
| Player `011981` registrations | 4 to 2 | 7 to 3 | 2.9 to 1.9 |
| Player `011981` games | 4 to 2 | 41 to 37 | 10.4 to 9.1 |
| Player `011981` RS shots | 4 to 2 | 163 to 159 | 4.7 to 3.2 |
| Player `011981` advanced | 9 to 7 | 128 to 124 | 8.3 to 6.4 |
| Team `OLY`, each of the 8 routes | one fewer | one fewer | 0.2 to 1.6 less |
| Unknown team, each of the 8 routes | 1 to 0 | 0 | 0.9 to 0.4 |
| Game 1 detail | 3 to 2 | 5 to 4 | 2.0 to 1.8 |
| Game 1, each of the 6 subroutes | same count, check without joins | same | 0.3 to 1.1 less |

- **Costs more:** the first team check in a season with nothing warm fills the teams list (three statements), 6.0 ms against 1.3 ms for the single club read (medians of five processes). Later checks read no SQL. An unknown player on `advanced` now runs two small statements instead of one (about 1 to 3 ms), because the check overlaps the scopes read.
- **HTTP hits:** unchanged, 0.8 to 1.6 ms.
- **Parity:** 82 requests covering the routes and cases above match in status and body. So do the details of all 7,065 games, the Advanced Leaders and first 100 players of all 27 seasons, membership for 588 clubs (exact, lower case and missing codes) and 15,797 people, and every season's portraits.
- **Fixtures:** no loaded game has a null round or a missing venue name, so session-only temporary tables covered a null round, a missing venue, zero capacity and crowd, and null neutral. All match.
- **Tests:** `frontend/e2e/api-season-identities.spec.js` is new (5 tests). It and the nine listed specs (58 tests) passed, and `npm run build` passes. Advanced Leaders portraits, Player Compare ranks and the game header were checked in the running app.
- **Portraits (`F-43`):** the image query now takes the smallest nonempty URL per player. None of the 4,530 player-seasons with a photo changed under the default plan. With `enable_sort` off, the old query picked another URL for 362 of them in bulk and 284 alone. The new one gives the same URL alone and in bulk with `enable_sort` or `enable_hashagg` off.
- **Unplayed game (`F-44`):** the game test now covers E2019 game 300. It fails against a build whose round lookup is limited to played games. After both repairs the 82 requests still match, `npm run build` passes, and so do the new spec and the leaders, game overview, player comparison and player advanced specs (36 tests).


<!-- blueprint:completion {"schemaVersion":1,"specBytes":9476,"specSha256":"55dc99a12a6ecd1f958b37b9e3903877f409c8a521f63b4b6b15fd8690859e9f","branch":"refs/heads/fix/streamline-season-identity-and-venue-queries","head":"a0398ecad65ee155a69f9a38abd1e655ccfd8675","baseRef":"refs/heads/live","baseCommit":"a0398ecad65ee155a69f9a38abd1e655ccfd8675","sourceTree":"393ec3c6e5e2f6b3937aa5c3c4d06427eac06628","absentOptional":[]} -->

## Findings

### streamline-season-identity-and-venue-queries/F-43 [P2] closed - Advanced Leaders and the player page can select different portraits

**File:** backend/src/db/season-identities.ts:379-398
**Found:** 2026-12-30 by /audit (scope: current, lens: quality)
**Why it matters:** The query selects distinct player and URL pairs without ordering, then keeps whichever nonempty URL arrives first. In the local data, 774 player-season pairs have multiple URLs, including 174 in E2025. With PostgreSQL enable_sort off in a read-only session, the new portrait assertion failed for E2025 RS PER leader 007975. The top ten and the single-player request selected different URLs. This also happens on local live. Both versions passed with the default plan.
**Suggested fix:** Give the shared query a stable choice per person, for example the minimum nonempty URL grouped by person key. That matched the default bulk result for all 4,530 local player-season pairs with a photo. Keep the empty-input shortcut and missing-photo fallback. Check the same player alone and in a batch under both plans.
**Resolution:** Fixed 2026-12-30 by /implement. getPlayerImages groups by person key and takes the minimum nonempty URL, with the empty-input shortcut and missing-photo fallback kept. All 4,530 local player-season portraits are the same as before under the default plan. With enable_sort off, and separately with enable_hashagg off, every portrait is the same alone and in a batch; the old query moved 362 in bulk and 284 alone with enable_sort off. The separate portrait read in getPlayerCareerIdentities was left as it is, since the spec keeps career reads intact. Closed 2026-12-30 by /audit. The E2025 test failed on live for 007975 with enable_sort off and passed on this branch. All 4,530 bulk portraits matched the default live selection under three planner settings. All 774 multi-URL cases also matched individually under each setting. Empty input ran no SQL.

### streamline-season-identity-and-venue-queries/F-44 [P3] closed - The game subroute test exercises only played games

**File:** frontend/e2e/api-season-identities.spec.js:53-63
**Found:** 2026-12-30 by /audit (scope: current, lens: tests)
**Why it matters:** Game 1 was played in both E2025 and E2000. Missing play-by-play does not exercise an unplayed game. In a read-only probe, adding a played-only filter to the round lookup left this test passing while Advanced returned 404 instead of 200 for E2019 game 300 and E2026 game 196. The unchanged implementation correctly returned 200.
**Suggested fix:** Include an unplayed game from a finished season, such as E2019 game 300. Assert the parent has played=false, then check the six subroutes and the unavailable Advanced response. Verify the test fails with a played-only guard.
**Resolution:** Fixed 2026-12-30 by /implement. The game test now checks that E2019 game 300 has played=false, that its box-score, team-flow, lineups, play-by-play and shots routes answer 200, and that Advanced is unavailable. It passes on the current build and fails (404 on box-score) on a separate build whose round lookup keeps only played games. Closed 2026-12-30 by /audit. The revised test passed for all six E2019 game 300 subroutes. Adding a played-only filter to the round query in memory caused the test to reject the 404. The real route returned 200 with Advanced unavailable.
