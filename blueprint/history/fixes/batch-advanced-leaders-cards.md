# Fix: Batch Advanced Leaders cards into one endpoint

**Type:** Fix
**Status:** verified
**Branch:** fix/batch-advanced-leaders-cards

## The problem

Opening the Advanced tab on Leaders (`/:season/leaders?scope=advanced`) creates a 35-request waterfall:

1. `AdvancedLeaders` in `frontend/src/leaders/AdvancedLeaders.jsx` first fetches `GET /:seasonCode/advanced/leaders?metric=per&limit=1` to discover available scopes.
2. Once `scope` resolves, it mounts 34 `AdvancedCard` components (`ADVANCED_STATS` in `frontend/src/leaders/leaderDefs.js`), each firing its own `GET /:seasonCode/advanced/leaders?metric=<key>&scope=<scope>&limit=5` request.
3. On the backend (`backend/src/routes/seasons.ts`), 27 of those 34 requests query the same `app_player_round_stats` table at the same `(seasonCode, scope, round)`, 4 query `app_player_round_win_shares`, and all 34 call `getPlayerImages` separately.

Browsers serialize those 34 requests into multiple waves and the backend repeats the same table reads dozens of times.

## The fix

Add a single cached batch endpoint `GET /:seasonCode/advanced/leaders/cards` (optional `scope` query param) and switch the Advanced Leaders landing grid to read from it in one request, keeping `GET /:seasonCode/advanced/leaders` unchanged for full boards:

- **Backend DB helper (`backend/src/db/season-advanced.ts`):** Add a single-round reader `getRoundStatBoardRows(seasonCode, scope, round)` selecting every published rate, per-100, and raw count column needed by `ROUND_STAT_METRICS` and `ROUND_PER_100_METRICS` (plus `personKey`, `playerName`, `clubCode`, `gamesPlayed`, `secondsPlayed`) in one query.
- **Backend route (`backend/src/routes/seasons.ts`):** Add `GET /:seasonCode/advanced/leaders/cards` (`allowQuery("scope")`) returning `{ scope, scopes, earlySeason, roundsPlayed, cards }`, where `cards` maps each of the 34 `ADVANCED_LEADER_METRICS` keys to its top-5 entries (exact same 50% `minGames` rule, `asc` order for `turnoversPer100`, `foulsPer100`, and `tovPct`, `desc` for all others, `all` scope for `rapm`, exact tie-breakers, club metadata, and headshots). Fetch the 5 underlying tables (`playerRoundRatings`, `playerRoundWinShares`, `playerRoundStats`, `playerOnOff`, `playerRapm`) in parallel once, compute all 34 top-5 slices in memory, and fetch player images once for the deduplicated union of returned players.
- **Frontend (`frontend/src/lib/api.js` and `frontend/src/leaders/AdvancedLeaders.jsx`):** Add `getAdvancedLeaderCards(seasonCode, { scope })` and use it on the Advanced Leaders landing view so opening `/:season/leaders?scope=advanced` makes 1 HTTP request total (no separate `scopesQuery` wait and no 34 per-card requests). Keep `AdvancedBoard` unchanged when `?metric=` is open.

Must not break:
- Exact top-5 entries, ordering, tie-breaking, values, club metadata, headshots, `earlySeason` footnote, and empty-scope handling compared to calling `GET /:seasonCode/advanced/leaders?metric=<key>&scope=<scope>&limit=5&order=<dir>` for every metric.
- Full board views (`?scope=advanced&metric=...`), sorting, paging, and game-share filtering on `GET /:seasonCode/advanced/leaders`.

## Build steps

- [x] **Step 1: Add `GET /:seasonCode/advanced/leaders/cards` on the backend**
  Add `getRoundStatBoardRows` in `backend/src/db/season-advanced.ts` and implement `GET /:seasonCode/advanced/leaders/cards` in `backend/src/routes/seasons.ts` (before or alongside `/advanced/leaders`), reusing the exact ranking, games-share filtering, and club/image enrichment rules.
  *Done when:* `cd backend && npm run build` passes and every one of the 34 cards in `/api/seasons/E2025/advanced/leaders/cards` matches `/api/seasons/E2025/advanced/leaders?metric=<key>&scope=<scope>&limit=5&order=<dir>` with strict deep equality on `DB_TARGET=local`.

- [x] **Step 2: Switch `AdvancedLeaders.jsx` landing grid to the batch endpoint**
  Add `getAdvancedLeaderCards` in `frontend/src/lib/api.js` and update `frontend/src/leaders/AdvancedLeaders.jsx` so the landing grid reads all 34 cards and available scopes from one query, while `?metric=` keeps using `AdvancedBoard`.
  *Done when:* `npm run build` and `cd frontend && npm run lint` pass, opening `/2025/leaders?scope=advanced` makes 1 `/advanced/leaders/cards` request (0 per-card `/advanced/leaders` requests), and all Leaders Playwright tests pass.

## Verify

1. Confirm `DB_TARGET=local` before running database or browser checks.
2. Run `npm run build` and `cd frontend && npm run lint` with zero errors.
3. Verify on `DB_TARGET=local` that every one of the 34 metrics in `GET /api/seasons/E2025/advanced/leaders/cards` (both default scope `RS` and `all`) matches the corresponding individual `GET /api/seasons/E2025/advanced/leaders` response with strict deep equality, and compare cold latency (35 sequential/parallel requests vs 1 batch request).
4. Run `cd frontend && npx playwright test leaders.spec.js` and verify all tests pass, plus verify via Playwright request interception that `/2025/leaders?scope=advanced` issues 1 cards request instead of 35.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5070,"specSha256":"f8998212d823f4b1ead8e82edff5e189878be80b86d7a0ef53b52a198cf9e2c8","branch":"refs/heads/fix/batch-advanced-leaders-cards","head":"781d99c49716491595f6adfe80ce045466563e2d","baseRef":"refs/heads/live","baseCommit":"781d99c49716491595f6adfe80ce045466563e2d","sourceTree":"7684e3a1364afaac29d8a6dce5bdc7ef307a2cb5","absentOptional":[]} -->
