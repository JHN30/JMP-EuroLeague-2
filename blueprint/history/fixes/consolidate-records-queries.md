# Fix: Consolidate Records and Record Book queries

**Type:** Fix
**Status:** verified
**Branch:** fix/consolidate-records-queries

## The problem

`backend/src/db/season-records.ts` fans out across all 27 `SUPPORTED_SEASONS` with `Promise.all` on every Records request, saturating the 10-connection `pg` pool (`backend/src/db/client.ts:15`):

- `playerSeasonRecords` runs 27 parallel queries for traditional metrics and 54 queries (27 `max(round_number)` + 27 selects) for advanced metrics.
- `singleGameRecords` and `teamGameRecords` each run 27 parallel queries plus 27 `clubLooks` lookups (up to 81 queries on cold cache).
- `teamSeasonRecords` runs 54 queries plus 27 `clubLooks` for advanced metrics, and 27 `clubLooks` for traditional metrics.
- `getRecordBook` runs 24 parallel multi-season queries (4 kinds x 6 headline metrics), scanning `app_season_player_stats_traditional`, `app_game_player_stats`, and `app_game_team_stats` 6 separate times each.

On cold cache (`X-Cache: MISS`), these requests queue dozens of queries behind 10 pool slots, causing multi-second latency and stalling concurrent traffic.

## The fix

Replace the per-season query loops in `backend/src/db/season-records.ts` (and helper queries in `backend/src/db/season-stats.ts`) with single multi-season SQL queries using `inArray(seasonCode, SUPPORTED_SEASONS)` and CTEs/window functions, without changing any route path, query parameter, or JSON response contract:

- **Season records (`player-seasons`, `team-seasons`):** Use one multi-season query per request. For advanced metrics, compute each season's latest `round_number` in a CTE (`GROUP BY season_code`) and join it once; apply per-season `seasonMinGames(seasonCode)` thresholds (via SQL `VALUES` join or post-filter before ranking). Keep overall top 50 plus each season's #1 (`overall_rn <= 50 OR season_rn = 1`), preserving exact `records`, `bySeason`, and `progression` results.
- **Game records (`single-games`, `team-games`):** Use one multi-season query with `isNotNull(column)` and `ROW_NUMBER() OVER (PARTITION BY season_code ORDER BY ...)` keeping up to 50 rows per season (or overall top 50 + intra-season candidates) so multi-step intra-season `progression` stays identical.
- **Club metadata (`clubLooks`):** Only load TV codes and crests for the distinct seasons present in the returned `records`, `bySeason`, and `progression` rows (via `looksFor`) instead of unconditionally calling `clubLooks` 27 times.
- **Record Book (`getRecordBook`):** Consolidate the 6 headline metrics per record kind so each underlying table is queried once per kind (4 queries total instead of 24), returning the exact same top-2 rows per metric and kind.

Must not break:
- Exact response shapes, ordering, tie-breakers, `lowerIsBetter` direction, `per=game` vs `per=total` rules, `minGames` and `volume` minimums, and `bySeason` / `progression` semantics across all 4 record kinds and `/records/book`.
- Existing route validation and caching in `backend/src/routes/seasons.ts` and `backend/src/response-cache.ts`.

## Build steps

- [x] **Step 1: Consolidate `getRecordRows` readers into single multi-season queries**
  Rewrite `playerSeasonRecords`, `singleGameRecords`, `teamSeasonRecords`, and `teamGameRecords` in `backend/src/db/season-records.ts` (and multi-season helpers in `backend/src/db/season-stats.ts`) to execute 1 main SQL query per request instead of 27-54, and scope `clubLooks` to seasons present in the result.
  *Done when:* `cd backend && npm run build` passes with zero TypeScript errors, and all 4 record kinds (traditional, advanced, `per=game`, `lowerIsBetter`) return identical `records`, `bySeason`, and `progression` payloads against `DB_TARGET=local`.

- [x] **Step 2: Consolidate `getRecordBook` from 24 queries to 1 query per kind**
  Rewrite `bookPlayerSeasons`, `bookSingleGames`, `bookTeamSeasons`, `bookTeamGames`, and `getRecordBook` in `backend/src/db/season-records.ts` so each record kind scans its table once for all 6 headline metrics instead of 6 separate queries.
  *Done when:* `cd backend && npm run build` passes, `/api/seasons/E2025/records/book` returns the exact same `sections` payload on `DB_TARGET=local`, and cold response time (`X-Cache: MISS`) is measurably faster (target >= 50% reduction).

## Verify

1. Confirm `/api/health` reports `"target":"local"` before testing.
2. Run `cd backend && npm run build` and verify clean TypeScript compilation.
3. Capture before/after JSON snapshots and cold (`X-Cache: MISS`) timings on `DB_TARGET=local` for:
   - `GET /api/seasons/E2025/records/book`
   - `GET /api/seasons/E2025/records/player-seasons?metric=pointsScored`
   - `GET /api/seasons/E2025/records/player-seasons?metric=pointsScored&per=game`
   - `GET /api/seasons/E2025/records/player-seasons?metric=per`
   - `GET /api/seasons/E2025/records/single-games?metric=points`
   - `GET /api/seasons/E2025/records/single-games?metric=gamePer`
   - `GET /api/seasons/E2025/records/team-seasons?metric=defensiveRating`
   - `GET /api/seasons/E2025/records/team-games?metric=pointsScored`
4. Run targeted Playwright Records specs (`cd frontend && npx playwright test records.spec.js records-layout.spec.js`) and verify all pass.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5218,"specSha256":"57c2c7ee9468a6a071f2ee4eadfad1ddf352563cd8dc9ca778c289e34e82fd2b","branch":"refs/heads/fix/consolidate-records-queries","head":"e18529da371cf8d6b74d67791994d53326f78400","baseRef":"refs/heads/live","baseCommit":"e18529da371cf8d6b74d67791994d53326f78400","sourceTree":"13c8653bcc4b2741947beb5e074592852a002026","absentOptional":[]} -->
