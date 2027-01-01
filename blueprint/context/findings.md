# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to merge while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-02 [P3] open - The readable-addresses redirect checks wait only the default 5 s and failed once on a cold run

**File:** frontend/e2e/readable-addresses.spec.js:25
**Found:** 2026-11-19 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** Each `toHaveURL` at lines 13 and 25 waits only the default 5 s for the canonical redirect. That redirect needs the page chunk and the entity's API answer first. In this review's first targeted run (4 specs, 4 workers, cold), `/2025/players/someone-else-003733` had not moved within 5000 ms and the test failed. It then passed 3 of 3 times with `--repeat-each=3`. A flaky new spec weakens the full-suite gate the spec relies on.
**Suggested fix:** Pass `{ timeout: 30_000 }` to these redirect waits, as other cold-load waits already do (for example detail-back-links.spec.js:42).
**Resolution:** Still open at 0591b69. The second redirect test (former line 25) was removed, while line 13 (`an old bare-code address opens the page and moves to the readable one`) still waits with the default 5 s timeout.

### F-03 [P3] open - Box-score and game-overview fixtures keep hyphenated person keys, so the asserted player links don't lead back to the fixture player

**File:** frontend/e2e/game-box-score.spec.js:58
**Found:** 2026-11-19 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The fixture keys `A-STARTER`, `A-DNP` and `A-LONG` contain a hyphen, which real keys never do (`[A-Z0-9]+`). So the expected links `/players/sam-starter-a-starter` (game-box-score.spec.js:58, game-overview.spec.js:160), `/players/sid-sitter-a-dnp` (game-box-score.spec.js:59) and `...-a-long` (game-box-score-layout.spec.js:116) read back as `STARTER`, `DNP` and `LONG`. Opening any of them would show "Player not found". The assertions pass but lock in links that are broken for these fixtures. progressive-disclosure.spec.js was already moved to the hyphen-free `PLAYER1` for this reason.
**Suggested fix:** Rename these fixture keys to hyphen-free forms (for example `ASTARTER`, `ADNP`, `ALONG`) and update the expected hrefs. Keep game-shooting specs that use the key consistent. No product change; no current requirement lost.
**Resolution:** At 95ac90f and ea50f57 the shared fixture still uses A-STARTER and game-overview.spec.js:202 still checks the hyphenated suffix. Still open at 0591b69: support/game-fixtures.js:97 still defines A-STARTER and A-DNP and game-overview.spec.js:132 still asserts `/players/sam-starter-a-starter`.

### F-10 [P2] open - Record caching bypasses the requested season's existence check

**File:** backend/src/response-cache.ts:72
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The middleware shares cache keys across allowed season codes before the route checks whether the season is loaded (`backend/src/routes/seasons.ts:249`). A warm cache can return a successful response for an allowed but unloaded season that would otherwise return 404. All 27 seasons were loaded in the local data reviewed.
**Suggested fix:** Validate season availability before sharing record payloads across season URLs, or keep the season in the response cache key.
**Resolution:** Still open on 2026-12-30. Batch 5 preserves the existing alias at backend/src/response-cache.ts:82-86. A hit at lines 213-216 still bypasses requestedSeason in backend/src/routes/seasons.ts:253-264. This predates compression.

### F-11 [P2] open - The historical acceptance script stops on a removed route

**File:** scripts/check-season-matrix.mjs:46
**Found:** 2026-12-02 by /audit (scope: full; lens: tests)
**Why it matters:** The script aborts on the first season because `/seasons/E2000/coverage` returns 404. Running an in-memory copy with that check omitted reached another stale assertion at line 81. The script expects 34 regular-season games per club for the cancelled 2019–20 season, even though all clubs finished at 28 and the API reports its status as `cancelled`.
**Suggested fix:** Align the script with the current coverage contract, use the season status to distinguish planned games from games at cancellation, and rerun all 27 seasons.
**Resolution:**

### F-14 [P2] open - Team Leaders hides failed data requests as missing coverage

**File:** frontend/src/leaders/teamData.js:141
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The combined loader reports only the team statistics query's errors. A failed advanced or standings request makes dependent metrics look unavailable and offers no retry, even when the selected phase supports those metrics.
**Suggested fix:** Preserve unaffected metrics and show a retryable error for the metrics whose source failed.
**Resolution:**

### F-17 [P3] open - Traditional game records limit rows before removing NULL values

**File:** backend/src/db/season-records.ts:323
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The traditional player and team single-game detail queries order nullable metrics descending before limiting, so PostgreSQL can put missing values ahead of real records. JavaScript removes those rows after the limit and cannot recover displaced records. The checked local headline metrics matched the Record Book, which already filters nulls in SQL.
**Suggested fix:** Filter null metrics before limiting and include the final tie-break columns in the SQL order.
**Resolution:**

### F-37 [P2] open - A malformed Evolution minute can create thousands of chart elements

**File:** backend/src/live/adapters.ts:233, frontend/src/live/lib/lead-chart.js:15 and frontend/src/live/components/Evolution.jsx:43,73
**Found:** 2026-12-23 by /audit independent (scope: current, lens: performance)
**Why it matters:** The adapter accepts every nonnegative safe integer as a game minute. The chart builds one guide per minute and searches all period boundaries for each one. With two synthetic observations at 0 and 3600, the adapter and chart scale accepted 3600. The chart's enumeration produced 716 period labels, 2885 minute guides and 2322345 comparisons. This would run again on chart updates. Only feed data or a developer recording can supply this value. No such game-night input or browser slowdown was observed.
**Suggested fix:** Reject impossible game minutes in the adapter using the existing six-hour game limit and retain the previous valid series. Guard chart generation against out-of-range restored data. Cover an outlier and a valid overtime.
**Resolution:** Still open at 03818fb. The adapter accepts arbitrary nonnegative integer minutes and Evolution uses the maximum to generate guides. At 95ac90f the adapter still accepts unbounded minutes, and Evolution.jsx:54 still creates periods up to the maximum minute. Confirmed at 0deedaa and 8f926ba in adapters.ts:233 and Evolution.jsx:54,83. At ea50f57 adapters.ts:239 still accepts unbounded minutes and the chart still enumerates them.

### F-38 [P3] open - Several imported Live helpers have no callers

**File:** frontend/src/live/lib/events.js:117, frontend/src/live/lib/scoring.js:158,177 and frontend/src/live/lib/quarters.js:56,85
**Found:** 2026-12-23 by /audit independent (scope: current, lens: quality)
**Why it matters:** The new modules include unused event grouping, lead, gain, foul and timeout calculations. Project searches found only the definitions of eventRows, biggestLeads, scoreGains, periodFouls and timeoutsLeft. Maintaining a second set of score calculations makes it harder to identify where to fix corrections.
**Suggested fix:** Remove the unused functions and their private dependencies. The active views already use pbpRows, gameFlow, timeoutsTaken and Header foul totals. No current requirement would be lost.
**Resolution:** Still open at 03818fb. Searching frontend/src for all five names returned their definitions only. At 95ac90f only eventRows and biggestLeads remain unused. Keep scoreGains, periodFouls and timeoutsLeft, which have callers in ScoreGain.jsx and LiveScoreboard.jsx. Confirmed the two unused definitions at 0deedaa and 8f926ba in events.js:119 and scoring.js:222. At ea50f57 only their definitions remain at events.js:119 and scoring.js:232.

### F-43 [P3] open - Deleted specs leave stale references in comments and AGENTS.md

**File:** frontend/e2e/api-response-cache.spec.js:102, frontend/e2e/records-api.spec.js:9, and AGENTS.md:316
**Found:** 2027-01-01 by /audit independent (scope: current; lens: quality)
**Why it matters:** Commit 0591b69 deleted `response-cache-fill.spec.js` and `records-layout.spec.js`, but `api-response-cache.spec.js:102` still states that `response-cache-fill.spec.js` covers cold fills, `records-api.spec.js:9` still states that `records-layout.spec.js` covers the full metric catalogue, and `AGENTS.md:316` still names `records-layout.spec.js` in the example Playwright command. Maintainers following those pointers will look for or invoke deleted files.
**Suggested fix:** Update the two spec comments to describe only the retained coverage and replace `records-layout.spec.js` in `AGENTS.md:316` with an existing layout spec.
**Resolution:**

### F-44 [P3] open - Deleting grouped-four-groups removes direct format and bracket coverage for E2008-E2011

**File:** frontend/e2e/grouped-three-groups.spec.js:9 and frontend/e2e/grouped-postseason.spec.js:23
**Found:** 2027-01-01 by /audit independent (scope: current; lens: tests)
**Why it matters:** Deleting `grouped-four-groups.spec.js` (approved in the fix spec) leaves the `E2008`-`E2011` (`top16Bo5Playoffs`) era without a test covering its season-format registry entry, `E1 v F2` quarterfinal bracket assembly, or four-group Top 16 UI on Standings, Home, and Games (only `qualifying-note.spec.js` and `records-api.spec.js` still touch `E2010` or `E2011`). Although `buildGroupedBracket` shares its code paths with `E2004` (two qualifiers per four-team group) and `E2012` (best-of-five playoffs), a registry regression specific to `E2008`-`E2011` would not be caught directly by the browser suite.
**Suggested fix:** Add a lightweight `E2008` `buildGroupedBracket` API check in `grouped-postseason.spec.js` or `grouped-three-groups.spec.js` if per-era registry coverage is desired; no application code change is needed.
**Resolution:**
