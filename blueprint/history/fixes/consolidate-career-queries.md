# Fix: Consolidate Player Career and Career Advanced queries

**Type:** Fix
**Status:** verified
**Branch:** fix/consolidate-career-queries

## The problem

Both Player Career routes in `backend/src/routes/seasons.ts` (`/:seasonCode/players/:personKey/career` and `/:seasonCode/players/:personKey/career/advanced`) iterate over a player's seasons two at a time via `forEachSeasonInTurn`:

- `/career` calls `getPlayer`, `getPlayerRegistrations`, two `getSeasonStats` (`RS` and `all`), and `getPlayerGameLog` per season. Because `getPlayer` executes 3 queries and each `getSeasonStats` executes 2 queries plus a correlated registration subquery, a 15-season veteran triggers 120+ DB queries across 8 sequential batches.
- `/career/advanced` calls `getPlayerLastAdvancedRound` twice per season (`RS` and `all`). Each call checks `getPlayerStatsScopes` and fetches every round of the season from `app_player_round_stats`, `app_player_round_ratings`, and `app_player_round_win_shares` just to pick the final round, triggering ~120 queries and reading thousands of discarded rows across 8 sequential batches.

## The fix

Replace the per-season `forEachSeasonInTurn` loops with batched multi-season queries scoped by `inArray(seasonCode, career.seasonCodes)`, preserving the exact JSON response shapes and ordering:

- **Career cards (`/career`):** Add multi-season career query helpers (in `backend/src/db/season-identities.ts`, `backend/src/db/season-stats.ts`, and `backend/src/db/season-games.ts`, or a focused career query module) that fetch all of a player's seasons in one parallel wave (~5-6 queries total regardless of career length):
  1. `app_people` rows across `seasonCodes`.
  2. `app_registrations` joined with `app_clubs` across `seasonCodes` (supplying both `registrations` and each season's active registration/position metadata).
  3. Player headshots from `app_season_player_stats_traditional` across `seasonCodes` (matching `getPlayerListDetails` fallback across phases/modes).
  4. `app_season_player_stats_{traditional,advanced,scoring,misc}` for `phase_code IN ('RS', 'all')` and `mode = 'perGame'` across `seasonCodes` (skipping redundant `COUNT(*)` and correlated `positionName` subqueries by reusing step 2's registrations).
  5. `app_game_player_stats` joined with `app_games`, `app_game_player_advanced`, and `app_clubs` across `seasonCodes` (capped at `CAREER_GAMES_LIMIT = 100` per season, ordered by `scheduledAt ASC, gameCode ASC`).
  6. Club TV codes for the player's `seasonCodes` (using cached `getClubTvCodes` or one batched query across `seasonCodes`).
- **Career advanced (`/career/advanced`):** Add `getPlayerCareerLastAdvancedRounds(seasonCodes, personKey)` in `backend/src/db/season-advanced.ts` using one SQL query: a `DISTINCT ON (season_code, scope)` CTE over `app_player_round_stats` (`scope IN ('RS', 'all')`, ordered by `round_number DESC`) left-joined on exact primary key to `app_player_round_ratings` and `app_player_round_win_shares`.
- Remove the now-unused `forEachSeasonInTurn` helper and `CAREER_SEASONS_AT_ONCE` constant from `backend/src/routes/seasons.ts` (and `getPlayerLastAdvancedRound` if no other callers remain).

Must not break:
- Exact JSON response contracts for `GET /:seasonCode/players/:personKey/career` and `GET /:seasonCode/players/:personKey/career/advanced`, including oldest-first season order, 404 when a player has no seasons, `entries: { RS, all }`, `advanced: { RS, all }`, per-season `games` cap (`100`), `advanced: null` when a game has no advanced row, and `player` / `registrations` / `tvCode` fallback behavior.

## Build steps

- [x] **Step 1: Consolidate `/career/advanced` into one multi-season query**
  Add `getPlayerCareerLastAdvancedRounds` in `backend/src/db/season-advanced.ts` and wire `GET /:seasonCode/players/:personKey/career/advanced` in `backend/src/routes/seasons.ts` to use it (removing unused `getPlayerLastAdvancedRound` if unreferenced).
  *Done when:* `cd backend && npm run build` passes and `/career/advanced` returns byte/deep-equal JSON across veteran and single-season players on `DB_TARGET=local` in 1 query.

- [x] **Step 2: Consolidate `/career` into one parallel multi-season query wave**
  Implement multi-season batched reads for player profile, registrations, per-game RS/all stats, game logs, and TV codes; wire `GET /:seasonCode/players/:personKey/career` in `backend/src/routes/seasons.ts` and remove `forEachSeasonInTurn`.
  *Done when:* `cd backend && npm run build` passes, `/career` returns deep-equal JSON across multi-season veterans (including traded players and players with partial/missing stats) on `DB_TARGET=local`, and cold latency is measurably faster (target >= 50% reduction).

## Verify

1. Confirm `DB_TARGET=local` before running database or browser checks.
2. Run `npm run build` (both backend `tsc` and frontend `vite build`) with zero errors.
3. Capture before/after JSON snapshots and cold timings on `DB_TARGET=local` for `/career` and `/career/advanced` across multiple players (a 10+ season veteran, a mid-career traded player, and a 1-season player) and confirm strict deep equality.
4. Run `cd frontend && npx playwright test player-career-layout.spec.js` and verify all tests pass.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5229,"specSha256":"264c5ddcf8da18acfe4b65c724a61e6ef1162ed3ad392900a8aac72a3a0c9254","branch":"refs/heads/fix/consolidate-career-queries","head":"81b238529041be64c2ac690df7f5dfb52e075da0","baseRef":"refs/heads/live","baseCommit":"81b238529041be64c2ac690df7f5dfb52e075da0","sourceTree":"79f4295f947df792ea256e3c21f76d6a936f1d52","absentOptional":[]} -->
