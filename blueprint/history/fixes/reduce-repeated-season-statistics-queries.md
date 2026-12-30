# Fix: Reduce repeated season statistics queries

**Type:** Fix
**Status:** verified
**Branch:** fix/reduce-repeated-season-statistics-queries

Batch 7 covers PERF-07 items 3 through 6 in the root `findings.md`. Start from local `live` at `6e70f74`. Leave items 1 and 2 (image lookups, identity checks and game venue reads) for Batch 8, including the checks deferred in [Batch 4](../history/fixes/cache-player-advanced-ranks.md).

## The problem

Home, Season Overview, Leaders and Player pages repeat database work on response-cache misses. Counts below come from the current helpers and exclude season validation and club metadata. Timings are single local E2025 cache misses, useful as examples only.

| Request | Current work | Local MISS |
| --- | --- | ---: |
| RS per-game stats, limit 500 | Page plus count, position subquery per row, 335 players | 130 ms |
| Overview's six per-game leaders | Six joined reads and six counts, up to 20 statements for ten stats | 96 ms |
| Season highs / RS round 38 | Six reads of the same played games per request | 27 / 8 ms |
| RS form, five games | Numbers every player's appearances before selecting qualified players, then awaits club codes | 51 ms |

## The fix

Keep the API, frontend, database schema and cache policy unchanged. Use existing Drizzle and `catalogRead` patterns. Keep season, competition, phase and mode restrictions in SQL.

- **Stats pages** (`backend/src/db/season-stats.ts`). Resolve one position per player in bulk for league reads. Preserve role `J`, active descending nulls last, then sort order and registration key. Keep players with no position and avoid multiplying traded players. Keep single-player reads selective. Use the existing extra row to detect `hasMore`. A complete first page gives its own total, including zero and exactly `limit` rows. Preserve exact totals for truncated and offset pages, including offsets past the end.
- **Leader cards** (`season-stats.ts` and `backend/src/routes/seasons.ts`). Replace the per-stat loop with one SQL statement over a shared qualified set. Select winners in PostgreSQL and return only their full stats rows. The local qualified list serializes to 478,834 bytes for 222 players, against 13,039 bytes for six cards. Reuse the existing sort allowlist and row shape. Each result must match the first player from the equivalent `qualified=true&sort=<stat>&order=desc&limit=1` request, including nulls last, entry ordinal ties, all-null metrics, repeated winners and empty pools. Keep sorted, unique lists of 1 to 10 stats and existing validation errors.
- **Season highs** (`backend/src/db/season-records.ts`). Read the played games and player lines once in one statement for all six metrics. Apply optional phase and round together. Ignore nulls separately per metric, then order by value descending, game code and person key ascending. Preserve card order, empty records, labels, string values, timestamps, portraits and both TV codes. Overlap independent club lookups. Leave Records and Record Book unchanged.
- **Player form** (`backend/src/db/season-form.ts`). Limit the per-player row numbering to qualified players and overlap the club-code lookup. Derive the latest round from all in-scope positive-minute appearances before qualification, preserving null for an empty result. Keep recent-game ordering, averages, previous ranks, ties, full-list ordering and Home highlight winners. Keep the shared form cache.

## Build steps

- [x] Capture local baselines, optimize stats pages and batch leader cards. *Done when:* a complete first page needs no separate count, one to ten cards use one stats statement, and full responses match the baseline.
- [x] Consolidate season and round highs, then narrow the form calculation. *Done when:* one joined source supplies all six highs, only qualified players enter the per-player window, and the full and highlight responses retain their values and order.
- [x] Add focused API regressions and record before/after measurements. *Done when:* the checks below pass and the results document query counts, rows returned and timings for each changed path.
- [x] Give tied form players a fixed order and test recent form against game logs (repairs `F-43` and `F-44`). *Done when:* the full and highlight answers no longer depend on PostgreSQL's row order, only tied players move, and the new tests fail when either bug is put back.

## Verify

1. Confirm `/api/health` reports `"target":"local"` before probes or tests. Capture baseline JSON before editing. Compare identical requests on fresh local servers, separating response-cache MISS and HIT medians over at least three runs. Count SQL statements separately from HTTP requests. Check representative query plans and rows returned so a single statement does not hide repeated scans or a full league transfer.
2. For E2025 RS, compare both stats modes, ascending and descending sorts, first/last/empty pages, `limit=500`, and `limit=3&offset=500` (empty, total 335). Check `personKey`, `minGames` overriding qualification, both clubs of `011981` (OLY and PAR), and missing positions in E2000 RS. Compare Overview's `assists,blocks,pir,pointsScored,steals,totalRebounds` and a ten-stat mix spanning all four stats tables against individual leaders.
3. Compare season highs and RS round 38, a tied result, an empty round and invalid round/phase combinations. Compare form windows 1, 5 and 20, full and highlights, including no prior games and a latest round with no qualified appearances. Use a focused fixture if local data lacks that case.
4. Run `npm run build` at the root. From `frontend/`, run the new API checks plus `npx playwright test api-response-cache.spec.js api-tv-codes.spec.js home-form-chart.spec.js overview-sections.spec.js leaders.spec.js player-statistics-layout.spec.js`. Check Home's Round in review and Hot right now, and Overview's leader cards against the baseline.

## Results

Measured 2026-12-30 on the local database, E2025, old code (`6e70f74`) against this branch. SQL counts leave out season validation and club metadata. MISS and HIT are HTTP medians over eight fresh servers per version, alternating which ran first.

| Request | SQL statements | Rows from SQL | MISS (ms) | HIT (ms) |
| --- | ---: | ---: | ---: | ---: |
| RS per-game stats, limit 500 | 2 → 1 | 336 → 335 | 131 → 50 | 5.2 → 5.0 |
| Cut-off first page of 25 | 2 → 2 | 27 → 27 | 15.6 → 13.7 | 1.4 → 1.2 |
| Offset past the end | 2 → 2 | 1 → 1 | 88 → 9.3 | 0.9 → 0.9 |
| One player | 2 → 1 | 2 → 1 | 4.3 → 4.8 | 0.8 → 0.8 |
| Six leader cards | 12 → 1 | 18 → 6 | 47 → 14 | 0.9 → 0.8 |
| Ten leader cards | 20 → 1 | 30 → 10 | 34 → 15 | 1.2 → 1.1 |
| Season highs | 6 → 1 | 6 → 6 | 26 → 15 | 0.8 → 0.9 |
| Highs, RS round 38 | 6 → 1 | 6 → 6 | 4.9 → 3.6 | 0.8 → 0.7 |
| RS form, five games | 1 → 1 | 222 → 222 | 58 → 50 | 2.0 → 2.1 |

- **Parity:** 8,364 comparisons over all 27 seasons (pages, leaders, form with highlights, highs) and 890 more for the final highs query gave no difference, including order. Raw HTTP bodies and nine error answers also match, and Home, Overview and Leaders show the same text.
- **Fixtures:** session-only temporary tables covered a latest round without a qualified player, a stat that is null for everyone, tied values, null positions and an empty pool. All match.
- **Plans:** the latest round (form) and the six maxima (highs) are `materialized`. Without it PostgreSQL repeated the first lookup eight times, and with missing statistics recomputed the maxima for every line and timed out.
- **Order of tied form rows:** now season points descending, then person key (`F-43`). This replaces the order PostgreSQL happened to give, so lists can order tied players differently from `live`. No value changed over 715 lists, and one of 2,860 highlight winners did (E2011 Final Four, one-game assists). Home's five-game winners are the same in every season. The form parity above was measured before this step.
- **Tests:** `frontend/e2e/api-season-stats.spec.js` is new. It and the six listed specs pass (56 tests), and `npm run build` passes.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":8158,"specSha256":"bd1a9919bf36963c931e577762c3413137df5a8ebd05c62077a999db80df54d4","branch":"refs/heads/fix/reduce-repeated-season-statistics-queries","head":"6e70f74a10fd9a8d98809429d11ce119cf3176e4","baseRef":"refs/heads/live","baseCommit":"6e70f74a10fd9a8d98809429d11ce119cf3176e4","sourceTree":"acecd99f807095460adf20263264a52cfa6d0fcd","absentOptional":[]} -->

## Findings

### reduce-repeated-season-statistics-queries/F-43 [P2] closed - Tied form highlights depend on PostgreSQL row order

**File:** backend/src/db/season-form.ts:126,46
**Found:** 2026-12-30 by /audit (scope: current, lens: quality)
**Why it matters:** The final form query has no ORDER BY and highlights keep the first player on a tie. For E2012 RS over three games, changing only the session's work_mem from its default to 64 kB moved 98 players in the result and switched the rebound highlight from 003042 to 004230. Both averaged 32/3 rebounds and 9.1 season points. Local live and Batch 7 agreed under each setting. This predates the change. Five-game highlights stayed the same across all 27 local seasons in this check.
**Suggested fix:** Agree on the tie rule before changing visible winners. Keep the current primary order by season points descending, add an explicit stable secondary order to the final query, and test that full and highlight responses choose the same tied player. Leave the rank windows unchanged so players still share ranks.
**Resolution:** Fixed 2026-12-30 by /implement. The final form query orders by season points descending (nulls last), then person key; the rank windows are unchanged. The E2012 RS three-game answer is now the same with work_mem at 4 MB and 64 kB (rebound highlight 003042). Over 715 lists (all 27 seasons, five windows) no value changed, and 1 of 2,860 highlight winners did: E2011 FF, one game, assists. No five-game winner, the window Home uses, changed. A new test checks the list order and that the highlights take the first tied player. It fails when the person key order is reversed. Closed 2026-12-30 by /audit. The complete E2012 RS three-game lists matched at 4 MB and 64 kB. Both players retained points rank 82 and 003042 won the rebound tie. The new test rejected reversed person keys in a read-only probe. The five-game regular-season highlights matched live across all 27 seasons.

### reduce-repeated-season-statistics-queries/F-44 [P3] closed - The form regression test misses reversed game order

**File:** frontend/e2e/api-season-stats.spec.js:73-89
**Found:** 2026-12-30 by /audit (scope: current, lens: tests)
**Why it matters:** The test checks window sizes and season figures without checking any recent average against game results. In a read-only E2025 RS probe, numbering games oldest first left all the tested five-game fields unchanged while changing all four highlights. The Home check also derives its expected winners from the same form response.
**Suggested fix:** For one player in that finished season whose first and last games differ, use the individual game lines to verify the latest game's points and the average of the last five positive-minute appearances against the two form responses.
**Resolution:** Fixed 2026-12-30 by /implement. A new test in frontend/e2e/api-season-stats.spec.js checks the first listed player's one-game and five-game points against their own game log, after confirming that their first and latest games differ. It fails when games are numbered oldest first. Closed 2026-12-30 by /audit. The test at lines 92-106 passed against the current query and independent game log. It failed the latest-game points assertion when the probe reversed the SQL ordering in memory.
