# Fix: Cache Player Advanced ranks

**Type:** Fix
**Status:** verified
**Branch:** fix/cache-player-advanced-ranks

Audit item: `PERF-04` in the untracked root `findings.md` (not a ledger finding). Base branch: local `live`.

## The problem

`GET /:seasonCode/players/:personKey/advanced` (`backend/src/routes/seasons.ts`) ranks one player by re-reading the whole league on every uncached request:

- `getPlayerAdvancedRanks` runs 5 league-wide queries (PER, Win Shares, usage, RAPM, on/off) and sorts six value lists. For E2025 `RS` that is about 156 KB of rows, as JSON, for each player viewed.
- `?extended=true` (Player Compare, once per player) then calls `getExtendedAdvanced`. It waits for all the other queries to finish, reads the same round of `app_player_round_stats` again (about 105 KB), and sorts 18 more lists.
- The league side is the same for every player in a season and scope. The response cache cannot help, because each player has a different address.

Baseline on the local database (E2025 `RS`, medians, 20 different players per row):

| Measure | Now |
|---|---|
| Plain request, response cache miss | 14.2 ms |
| Extended request, response cache miss | 12.9 ms |
| League queries per plain / extended request | 5 / 6 |
| The 5 league queries alone, in parallel | 4.3 ms |

## The fix

Keep the league side once per season and scope, and only look the player up in it. All changes are in the backend; the answer does not change.

- **One cached lookup** in `backend/src/routes/seasons.ts`, wrapped in `remembered()` and keyed by season, scope, early/full season, latest round and games counted in the scope and season. A new round (`F-39`) or another result in the same round (`F-40`) refreshes the ranks. For each metric it holds the sorted values, the spread and the minimum minutes. It also holds each player's own value for the six main metrics, and the set of players in the round table's group.
- **Five queries fill it, not six.** `getRoundStatRows` already returns `usgPct` for the same players, round and minimum as `getUsageLeaders` (checked: identical for E2025 `RS`), so usage comes from it. `getUsageLeaders` then has no callers and is removed.
- **Ranking a player** uses the kept sorted list, with no query and no sort.
- **Extended figures** use the same lookup and the player's own last round row, which the main `Promise.all` already reads. The extra sequential wait disappears.

Two choices that differ from the audit text:

- **No binary search.** Counting through a sorted list of at most 452 values is negligible next to the queries and sorts being removed, so the existing count stays.
- **No custom cache size.** The supported seasons have 143 season and scope pairs, well under the `remembered()` default of 1000.

Must not break:

- Every field, value and key order of the answer, plain and extended, including `rank: null` for players under the minimum minutes and extended values shown without a rank.
- Turnover metrics (`turnoversPer100`, `tovPct`) rank lowest first; equal values share a rank.
- A traded player's on/off rank uses the club with the most on-court time, while the group keeps one row per club.
- The on/off group counts a missing rating as 0 today. No supported season has such a row above the minimum minutes, so this stays as it is.
- A failed league read is not kept (`remembered()` already drops it), and cached values are never changed by a request.

Not in this fix: the sequential `getPlayer` and `getPlayerStatsScopes` checks before the main queries. They belong to Batch 8 (`PERF-07`).

## Build steps

- [x] **Step 1: Rank players from one cached league lookup**
  Add the lookup, make `getPlayerAdvancedRanks` and `getExtendedAdvanced` read from it, and remove `getUsageLeaders`.
  *Done when:* `npm run build` passes, answers are byte-identical to `live` for the cases under Verify, and a second player in the same season and scope runs 0 league queries, plain or extended.

- [x] **Step 2: Key the league lookup by the latest round (repairs `F-39`)**
  Resolve the scope's latest round through `getStatsRounds` before the cached lookup and pass it as a key argument, with its own value when the scope has no round yet.
  *Done when:* with the round list and the league cached at different times, a newly published round gives the same plain and extended answers as `live`, is read once for all players (5 league queries), and costs the next player 0.

- [x] **Step 3: Refresh rankings when another game counts in the same round (repairs `F-40`)**
  Read the latest round and cumulative games with the uncached player scope lookup. Include whole-season games because RAPM covers every phase.
  *Done when:* after a new result within the same round, a newly qualified player's plain and extended ranks match `live`, concurrent requests share five league reads and the next player adds zero. Preserve the response shape and the existing response cache.

## Verify

1. Confirm `/api/health` reports `"target":"local"`, and have every script check the target before it queries.
2. Run `npm run build` from the root. No frontend file changes, so there is no frontend lint to run.
3. Compare `live` and the branch with `assert.deepStrictEqual` and the raw response text, plain and extended:
   - every player and scope of E2025, E2026, E2019 (cancelled season), E2007 and E2000, which must include traded players and players under the minimum minutes;
   - the early-season path, by raising `EARLY_SEASON_ROUNDS` in scratch copies of both versions, because no supported season in the local database has fewer than 10 rounds;
   - error answers: unknown player (404), invalid key and invalid scope (400).
4. Count queries for the first and second player of a season and scope: 5 league queries, then 0.
5. Repeat the baseline timings with players not yet in the response cache, and report the first (cold) request and later ones separately.
6. Run `cd frontend && npx playwright test smoke.spec.js urls-and-titles.spec.js player-advanced-layout.spec.js compare.spec.js compare-player-layout.spec.js`.
7. Replay `F-39` with a simulated clock and publication, against `live`, the version before Step 2 and the repaired one: round list read at minute 0, league at minute 9, new round at minute 10, players at minute 11. Repeat for a scope whose first round is published while the empty round list is still cached.
8. Replay `F-40` on local E2026 RS Round 20. Warm the league before game 195 with MAD and DUB carrying Round 19 totals, then include the game. Request JUJ in both modes and compare with `live`. Count league reads during the refresh and on the next player.

**Expected gain:** the league queries are about 4 ms of a 13 to 14 ms local request, so the audit's 70 to 85% is unlikely on local timings. The gain should be larger on Neon, where each round trip and transferred byte costs more, but that will not be measured.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":6904,"specSha256":"2a14bdcd4a2ef3226d0c209e6e71ab409e9b2151ace36854672ae6da14deb295","branch":"refs/heads/fix/cache-player-advanced-ranks","head":"4e1a21752d521521013c32822060fe80d04ec1b9","baseRef":"refs/heads/live","baseCommit":"4e1a21752d521521013c32822060fe80d04ec1b9","sourceTree":"4f7efe45a7fdd7f64a8e01124293eaab9380d13b","absentOptional":[]} -->

## Findings

### cache-player-advanced-ranks/F-39 [P1] closed - Player Advanced can rank a new round against the previous round's league

**File:** backend/src/routes/seasons.ts:1235-1238,1329-1339 (also backend/src/db/season-advanced.ts:90 and frontend/src/players/PlayerAdvancedSection.jsx:134,213-221)
**Found:** 2026-12-30 by /audit (scope: current, lenses: quality, performance, tests)
**Why it matters:** `leagueAdvanced` reads the latest round inside a ten-minute cache keyed only by season, scope and sample. The round list has its own ten-minute expiry and can already be warm from Advanced Standings. A different player's uncached response can therefore combine fresh stats with obsolete ranks even after the round list refreshes. Reproduced against local E2026 RS rows with a simulated clock and publication. Warm the round list at minute 0 with Round 19, fill the league at minute 9, expose Round 20 at minute 10 and request JUJ at minute 11. Both handlers returned Round 20 and 6,256 seconds played. Local live (4e1a217) ranked usage 187 of 251. Batch 4 returned null of 250, so the scorecard incorrectly reports under 100 minutes. The rank recovered after league expiry. The existing browser tests and static parity checks miss this transition.
**Suggested fix:** Resolve the latest scope round through `getStatsRounds` before the league cache lookup, pass it as a key argument (including a distinct no-round case), and use that round for the fill. Keep the season, scope and early/full dimensions. Add a staggered-expiry regression check for plain and extended answers that verifies one shared refill on round change and zero further league queries for the next player.
**Resolution:** 2026-12-30 by /implement (Step 2): the latest scope round is resolved before the cached lookup and is part of its key, with a separate value for a scope without rounds. Replayed with a simulated clock and publication on local E2026 RS and E2025 PS: before the repair every plain and extended answer differed from live (634 of 634 and 248 of 248), after it none did, with one shared refill of 5 league queries and 0 for the next player. The replay was a scratch script, since no unit test runner is configured. Closed by /audit on 2026-12-30. Replayed the staggered expiry against local live (4e1a217). JUJ returned 187 of 251 at minute 11. Plain and extended responses matched on both the E2026 RS 19 to 20 transition and the E2025 PS empty to populated transition. Concurrent requests shared five league reads and the next player added zero. F-40 covers a separate case where the round number stays unchanged.

### cache-player-advanced-ranks/F-40 [P1] closed - A second publication in the same round can leave qualified players unranked

**File:** backend/src/routes/seasons.ts:1238-1246,1263,1276-1279,1337-1356 (also frontend/src/players/PlayerAdvancedSection.jsx:134,213-221 and frontend/src/comparisons/ComparePlayerStats.jsx:66-81)
**Found:** 2026-12-30 by /audit (scope: current, lenses: quality, performance, tests)
**Why it matters:** A round can have multiple publications. Local E2026 RS Round 20 already has five played games and five pending. The cache key stays the same when another game finishes in that round, but the player's own rows are read fresh. In a controlled replay, warm the Round 20 league for another player with MAD and DUB carrying their Round 19 stats before game 195. Then expose the actual local Round 20 rows and request JUJ before the ten-minute expiry. His playing time rose from 5,530 to 6,256 seconds. Both plain and extended responses showed his new playing time but returned a null usage rank out of 250. The scorecard falsely says he played under 100 minutes. The unmodified live handler and an empty branch cache both returned 187 of 251. This was simulated in memory without changing the database.
**Suggested fix:** Make the cached league distinguish publications within a round. For example, include a fresh count of completed games for that scope and round alongside the round number, obtained with an existing uncached database read. Keep one shared fill per version. Replay a same-round update that crosses the minutes threshold, compare plain and extended results with live, and verify concurrent requests share the refresh and the next player adds no league reads.
**Resolution:** Repaired 2026-12-30 by /implement, Step 3. The uncached player scope query now also reads the latest standings round, round count and cumulative games. The league cache key includes scope and season games so RAPM refreshes across phases. Closed 2026-12-30 by /audit after reviewing backend/src/db/season-advanced.ts:79-108 and backend/src/routes/seasons.ts:1238-1248,1320-1346 against local live (4e1a217). Replayed game 195 in E2026 RS Round 20 with local data and a simulated publication. The game count advanced from 194 to 195, JUJ ranked 187 of 251 in both modes, and the responses matched live byte for byte. Concurrent calls shared five league reads and the next player added zero. Both F-39 transitions and the failed-read retry passed. The latest round, round count and game total matched standings across all 143 local season and scope pairs. Backend typecheck and all 46 targeted browser tests passed.
