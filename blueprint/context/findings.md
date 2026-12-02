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
**Resolution:**

### F-03 [P3] open - Box-score and game-overview fixtures keep hyphenated person keys, so the asserted player links don't lead back to the fixture player

**File:** frontend/e2e/game-box-score.spec.js:58
**Found:** 2026-11-19 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The fixture keys `A-STARTER`, `A-DNP` and `A-LONG` contain a hyphen, which real keys never do (`[A-Z0-9]+`). So the expected links `/players/sam-starter-a-starter` (game-box-score.spec.js:58, game-overview.spec.js:160), `/players/sid-sitter-a-dnp` (game-box-score.spec.js:59) and `...-a-long` (game-box-score-layout.spec.js:116) read back as `STARTER`, `DNP` and `LONG`. Opening any of them would show "Player not found". The assertions pass but lock in links that are broken for these fixtures. progressive-disclosure.spec.js was already moved to the hyphen-free `PLAYER1` for this reason.
**Suggested fix:** Rename these fixture keys to hyphen-free forms (for example `ASTARTER`, `ADNP`, `ALONG`) and update the expected hrefs. Keep game-shooting specs that use the key consistent. No product change; no current requirement lost.
**Resolution:**

### F-06 [P2] open - Team profiles show cancelled fixtures as upcoming

**File:** frontend/src/teams/TeamPage.jsx:611
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The team header and overview treat all unplayed games as upcoming. The local API returned six cancelled 2019–20 Real Madrid fixtures and zero scheduled ones. Chromium still showed both Next game and Upcoming games on that team page. Teams with cancelled fixtures in 2021–22 are also affected.
**Suggested fix:** Use the API's scheduled-game filter for upcoming sections and retain the unfiltered history for archived fixtures.
**Resolution:**

### F-07 [P2] open - Game Flow invents statistics when play-by-play is missing

**File:** frontend/src/games/GameDetailPage.jsx:577
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Empty events are passed to `computeGameFlow` and the resulting zeroes render as zero lead changes, zero ties and “Never led” for both teams. Reproduced in Chromium for 2000–01 game 8, a 75–73 result with no play-by-play rows.
**Suggested fix:** Show that event-derived figures are unavailable when the event feed is empty. Keep any available period scores.
**Resolution:**

### F-08 [P2] open - Player pagination can skip pages while loading

**File:** frontend/src/players/PlayersPage.jsx:174
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Placeholder data leaves the old cards and `hasMore` in place while the displayed range immediately takes the new offset. In Chromium with a delayed response, Next stayed enabled and a second click skipped from the first page to the third. Passing the final page can leave the directory empty without its Previous control.
**Suggested fix:** Show the range for the rendered response and disable page advances during placeholder loading. Keep a way back when an offset returns no players.
**Resolution:**

### F-09 [P2] open - The Live page keeps using the time it was opened

**File:** frontend/src/live/LivePage.jsx:62
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The current-time value never changes, so a tab open across a date boundary or the 2½-hour cutoff never reevaluates its eligibility using the actual time. In a clock-controlled Chromium session the Live page still showed “No games today” after midnight on a game day, then started opening live games after a reload.
**Suggested fix:** Reevaluate at relevant time boundaries and on focus. Add clock-controlled tests for a tab that stays mounted.
**Resolution:**

### F-10 [P2] open - Record caching bypasses the requested season's existence check

**File:** backend/src/response-cache.ts:72
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The middleware shares cache keys across allowed season codes before the route checks whether the season is loaded (`backend/src/routes/seasons.ts:249`). A warm cache can return a successful response for an allowed but unloaded season that would otherwise return 404. All 27 seasons were loaded in the local data reviewed.
**Suggested fix:** Validate season availability before sharing record payloads across season URLs, or keep the season in the response cache key.
**Resolution:**

### F-11 [P2] open - The historical acceptance script stops on a removed route

**File:** scripts/check-season-matrix.mjs:46
**Found:** 2026-12-02 by /audit (scope: full; lens: tests)
**Why it matters:** The script aborts on the first season because `/seasons/E2000/coverage` returns 404. Running an in-memory copy with that check omitted reached another stale assertion at line 81. The script expects 34 regular-season games per club for the cancelled 2019–20 season, even though all clubs finished at 28 and the API reports its status as `cancelled`.
**Suggested fix:** Align the script with the current coverage contract, use the season status to distinguish planned games from games at cancellation, and rerun all 27 seasons.
**Resolution:**

### F-12 [P2] open - Missing advanced figures appear as zero or as wins above expectation

**File:** frontend/src/season/seasonContext.js:72
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** `Number(null)` becomes zero. This plots missing ratings at zero, turns missing Pythagorean wins into apparent wins above expectation, and produces zero league pace or rating at lines 35–36. The local regular-season responses checked did not contain these null fields, but the response allows them.
**Suggested fix:** Preserve nulls, exclude clubs without the required value from the relevant chart or ranking, and use the existing unavailable display for missing league values.
**Resolution:**

### F-13 [P2] open - Incomplete regulation scores are counted as non-overtime games

**File:** frontend/src/season/seasonContext.js:47
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The API returns null regulation points when a period score is missing. Those games stay in the overtime denominator without contributing to the count. The page reports an exact season count and share even with incomplete coverage. The 27 local regular-season response samples had complete regulation scores.
**Suggested fix:** Report the rate over games with known regulation scores and label that coverage, or suppress the season-wide figure if it is unknown.
**Resolution:**

### F-14 [P2] open - Team Leaders hides failed data requests as missing coverage

**File:** frontend/src/leaders/teamData.js:141
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The combined loader reports only the team statistics query's errors. A failed advanced or standings request makes dependent metrics look unavailable and offers no retry, even when the selected phase supports those metrics.
**Suggested fix:** Preserve unaffected metrics and show a retryable error for the metrics whose source failed.
**Resolution:**

### F-15 [P3] open - Games silently selects the final round after a next-game lookup fails

**File:** frontend/src/games/FixturesPage.jsx:71
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The same fallback handles a healthy empty schedule and a failed next-game request. A transient failure during the season can send a user with no round selected to the last round without explanation.
**Suggested fix:** Keep explicitly selected rounds usable and offer a retry when the default round cannot be determined.
**Resolution:**

### F-16 [P3] open - A live URL with a subpath can probe the wrong health endpoint

**File:** backend/src/index.ts:46
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Configuration accepts a URL with a path and no trailing slash. Relative URL resolution replaces that final path component when building the health URL. A healthy live app hosted in a subdirectory can therefore leave its visitors at the waiting screen until they use the manual link.
**Suggested fix:** Normalize the configured app path before resolving `api/health`, or validate that the live app URL is an origin if subpath deployments are unsupported.
**Resolution:**

### F-17 [P3] open - Traditional game records limit rows before removing NULL values

**File:** backend/src/db/season-records.ts:323
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The traditional player and team single-game detail queries order nullable metrics descending before limiting, so PostgreSQL can put missing values ahead of real records. JavaScript removes those rows after the limit and cannot recover displaced records. The checked local headline metrics matched the Record Book, which already filters nulls in SQL.
**Suggested fix:** Filter null metrics before limiting and include the final tie-break columns in the SQL order.
**Resolution:**

### F-18 [P3] open - Shared tab panels lack accessible names tied to their tabs

**File:** frontend/src/lib/TabStrip.jsx:103
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The shared component moves focus to a `tabpanel` but does not give it an accessible name or reference the active tab. Screen-reader users can lose the context of the panel they just opened.
**Suggested fix:** Use panel-scoped tab IDs and label each shared panel from its active tab.
**Resolution:**

### F-19 [P2] open - A missing value can win a team comparison

**File:** frontend/src/lib/comparisonMath.js:3
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The winner helper treats null as zero. For a missing defensive rating against a rating of 95 it returns the missing side as the winner. Team Quick Compare supplies nullable statistics and highlights the missing value as having the edge (`frontend/src/teams/TeamQuickCompare.jsx:135`). Verified by invoking the shared comparison helper with those inputs.
**Suggested fix:** Use the existing null-preserving conversion and skip the winner highlight when either input is missing.
**Resolution:**
