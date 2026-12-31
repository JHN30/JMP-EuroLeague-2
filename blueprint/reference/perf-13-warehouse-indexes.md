# PERF-13 — Season query indexes

**Publisher review required.** The app reads the warehouse's season tables. The local PostgreSQL 18.6 copy of `gold` had all 11 primary keys and one secondary index, `idx_flat_shots_person_code (person_code)`. The tests below used temporary copies. The original tables, Neon, the publisher and application migrations are unchanged.

## Six candidates for the next warehouse build

Start with shots for long careers, then round statistics and game lists. Check for equivalent keys on the actual target first. These definitions are for the warehouse owner's staging build, using the local schema names. The publisher should build indexes on the loaded tables before swapping them into service, refresh planner statistics and preserve the definitions across rebuilds. Keep the existing shots index pending review of other consumers.

```sql
CREATE INDEX app_shots_season_person_idx
    ON gold.app_shots (competition_code, season_code, person_code);
CREATE INDEX app_player_round_stats_person_scope_idx
    ON gold.app_player_round_stats (competition_code, season_code, person_key, scope);
CREATE INDEX app_player_round_ratings_person_scope_idx
    ON gold.app_player_round_ratings (competition_code, season_code, person_key, scope);
CREATE INDEX app_player_round_win_shares_person_scope_idx
    ON gold.app_player_round_win_shares (competition_code, season_code, person_key, scope);
CREATE INDEX app_games_phase_round_idx
    ON gold.app_games (competition_code, season_code, phase_code, round_number);
CREATE INDEX app_games_latest_idx
    ON gold.app_games (competition_code, season_code, played, scheduled_at DESC NULLS LAST, game_code);
```

The six indexes used about 31.6 MiB together on this copy. Placing the player before scope lets the same stats index serve scope discovery. Leaving round number out kept each round index at 7,248 KiB versus about 29 MiB with it. Sorting 38 matching rows was inexpensive. The latest-games key matches the exact listing order, including ties. Its separate count still touched 34 blocks.

## Measurements

Warm server execution in milliseconds and total buffer accesses per statement, including joins. The two right columns compare the same temporary tables before and after adding all six indexes. The original column shows why absolute timings on temporary data are only estimates. Neither network nor publication cost is included.

| E2025 read | Original ms / blocks | Copy before | Copy after |
| --- | ---: | ---: | ---: |
| Shots, 005985 (426 attempts) | 2.766 / 689 | 2.266 / 438 | 0.423 / 178 |
| Shots, 003527 (87 attempts) | 0.556 / 682 | 1.760 / 573 | 0.277 / 322 |
| Player round stats | 0.220 / 155 | 0.230 / 155 | 0.029 / 41 |
| Ratings | 0.212 / 155 | 0.210 / 155 | 0.028 / 41 |
| Win shares | 0.201 / 155 | 0.206 / 155 | 0.026 / 41 |
| Player scopes with standings | 1.097 / 423 | 1.113 / 502 | 0.607 / 230 |
| Played games, RS round 10 | 0.163 / 42 | 0.167 / 42 | 0.065 / 11 |
| Latest played games | 0.407 / 42 | 0.402 / 42 | 0.070 / 13 |
| League form, five recent games | 36.549 / 4,889 | 37.319 / 4,889 | 36.687 / 4,877 |

The original shots query used a bitmap heap scan and filtered out 873 rows for 003527. The round list discarded 392 of 402 games. Existing round primary keys reached the correct rows but needed repeated index lookups. For E2024, shots fell from 2.822 to 1.430 ms on the copy, stats from 0.185 to 0.028 ms, scope discovery from 1.296 to 0.823 ms and latest games from 0.344 to 0.074 ms. Results depend on PostgreSQL version, statistics, cache and data layout. E2024 shots still used more buffers on the indexed copy than on the original (1,550 vs 654). Recheck this plan on staging.

## Exclusions

- **Game player stats.** A season/person key reduced E2025 game log time from 1.127 to 0.617 ms on the first copy, but league form reads every qualified player's games. PostgreSQL chose a more expensive join, increasing accesses from 4,934 to 32,980 and time from 35.681 to 65.297 ms. An isolated trial of just this key reproduced the increase in both years. Keep the primary key and recheck both workloads if a different index is proposed.
- **Registrations.** The original person and club reads filtered out 1,044 and 1,025 rows but took only 0.148 and 0.248 ms. Both proposed indexes together saved less than 0.2 ms combined in one trial. The person key alone increased roster accesses from 131 to 437 and league page accesses from 153 to 459. Defer both.
- **Four season player tables.** Adding person after phase and mode on all four saved about 0.24 ms for a single player but increased E2025 league page accesses from 145 to 429, with no timing win. Defer those four indexes.

## Recheck after a warehouse refresh

From the repository root, with the local copy populated, run the standalone read-only check. Add `--plans` for the full median plans. The script will reject a remote target.

```powershell
Set-Location backend
$env:DB_TARGET = 'local'
npx --no-install tsx scripts/check-season-indexes.ts
```

The check inventories `pg_indexes` and captures the actual SQL and bindings from the season repositories. It measures E2025 / 003527 / DUB and E2024 / 012640 / PRS, plus E2025 shooter 005985. Each statement uses one warm-up and the median of nine `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON)` runs. Counts are separate from pages.

For the controlled trial, a single local transaction copied all rows and existing indexes of the five affected tables to same-named session tables with `LIKE ... INCLUDING INDEXES`, then ran `ANALYZE` on those copies. Identical bound statements ran against the original, the copies, then the copies with the proposed keys. All 33 ordered SQL results matched by digest across all three states. The transaction rolled back and the original inventory was rechecked. Trials of the excluded keys used separate transactions.

On a publisher test build, compare results and plans before and after adding the keys and again after a full refresh. Check index build time, storage, both game log and form, and shot reads across career lengths. Only the warehouse owner can confirm which keys survive publication and the actual benefit on Neon.
