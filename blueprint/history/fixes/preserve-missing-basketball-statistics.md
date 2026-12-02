# Fix: Preserve missing basketball statistics

**Type:** Fix
**Status:** verified
**Branch:** `fix/preserve-missing-basketball-statistics`
**Fixes:** F-07, F-12, F-13, F-19

## The problem

- **F-07.** Game Flow derives lead changes, ties, and scoring runs from empty play-by-play. A completed game can show zero ties and “Never led” for both teams even when its event history is unavailable.
- **F-12.** Season Overview turns missing advanced values into zero. That can place a team at zero on the ratings chart or credit it with wins above expectation when its expected wins are missing.
- **F-13.** Season Overview includes games with missing regulation scores in the overtime denominator and displays an exact overtime count.
- **F-19.** The comparison winner helper treats a missing value as zero, so a missing defensive rating can receive the winner highlight.

## The fix

Keep missing values unavailable wherever these screens derive facts from them. Preserve valid zeroes, numeric strings from the API, and existing behavior for complete data. Work within the existing frontend data helpers and components.

## Build steps

- [x] **Keep missing values out of season ratings and overtime figures (F-12, F-13).** In Season Overview, show the existing unavailable display for missing pace, offensive rating, and overtime figures. Plot teams only when both ratings are available. Use the existing calculated league-average reference line only when valid ratings are available to calculate it. Include a club in the wins-above-expectation list only when its actual and expected wins are available. Show the overtime count and share only when every distinct game counted has both regulation scores. Keep the close-game share based on available final scores. Done when partial data produces no fabricated rating, expectation, or overtime number and complete data still shows the expected chart, count, and percentage.
- [x] **Show unavailable Game Flow when play-by-play is empty (F-07).** Give the Game Flow tab an unavailable state for event-derived metrics and the score flow chart. Keep available period scores and the existing request loading and error states. Done when a played game with no events shows the unavailable state and any period scores, while a game with events still shows its flow metrics and chart.
- [x] **Require two values for a comparison winner (F-19).** Use the existing null-preserving conversion in the comparison winner helper. Keep the current directions, tie behavior, and visible value formatting. Done when Team Quick Compare shows its valid value and the unavailable display for the other team without highlighting a winner. A pair of valid values still highlights the better side, including a valid zero where applicable.

## Verify

- Extend focused Playwright coverage for Season Overview, Game Flow, and Team Quick Compare using local API responses or targeted fixtures. Include partial regulation scores and missing expected wins, plus complete-data cases. A played game from 2000–01 with no play-by-play provides a real archive check for F-07.
- Check `/api/health` reports `"target":"local"` before running the affected Playwright specs. Run `npm --prefix frontend run lint` and the frontend production build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3261,"specSha256":"ab1d9558d7d920e872efe177fa62f9f0d40c3ea2d0e2303c07b4c869806f7850","branch":"refs/heads/fix/preserve-missing-basketball-statistics","head":"25c46ee66e21ca79343da049ef1d98275cede80a","baseRef":"refs/heads/master","baseCommit":"25c46ee66e21ca79343da049ef1d98275cede80a","sourceTree":"dd53bdc44432679e077eec0b9080af664338fefa","absentOptional":[]} -->

## Findings

### preserve-missing-basketball-statistics/F-07 [P2] closed - Game Flow invents statistics when play-by-play is missing

**File:** frontend/src/games/GameDetailPage.jsx:577
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Empty events are passed to `computeGameFlow` and the resulting zeroes render as zero lead changes, zero ties and “Never led” for both teams. Reproduced in Chromium for 2000–01 game 8, a 75–73 result with no play-by-play rows.
**Suggested fix:** Show that event-derived figures are unavailable when the event feed is empty. Keep any available period scores.
**Resolution:** Closed by `/audit current` on 2026-12-03. `game-flow-layout.spec.js` passed with a mocked empty feed, with play-by-play present, and with the real 2000–01 archive game 8. Period scores remain visible with an empty feed.

### preserve-missing-basketball-statistics/F-12 [P2] closed - Missing advanced figures appear as zero or as wins above expectation

**File:** frontend/src/season/seasonContext.js:72
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** `Number(null)` becomes zero. This plots missing ratings at zero, turns missing Pythagorean wins into apparent wins above expectation, and produces zero league pace or rating at lines 35–36. The local regular-season responses checked did not contain these null fields, but the response allows them.
**Suggested fix:** Preserve nulls, exclude clubs without the required value from the relevant chart or ranking, and use the existing unavailable display for missing league values.
**Resolution:** Closed by `/audit current` on 2026-12-03. `overview-sections.spec.js` passed for partial and complete advanced data. A browser probe also confirmed that the fallback average uses only rated clubs, and missing expected wins do not produce a ranking.

### preserve-missing-basketball-statistics/F-13 [P2] closed - Incomplete regulation scores are counted as non-overtime games

**File:** frontend/src/season/seasonContext.js:47
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The API returns null regulation points when a period score is missing. Those games stay in the overtime denominator without contributing to the count. The page reports an exact season count and share even with incomplete coverage. The 27 local regular-season response samples had complete regulation scores.
**Suggested fix:** Report the rate over games with known regulation scores and label that coverage, or suppress the season-wide figure if it is unknown.
**Resolution:** Closed by `/audit current` on 2026-12-03. `overview-sections.spec.js` passed for partial and complete regulation data. A browser probe confirmed that duplicate games count once and that the close-game share stays available when overtime coverage is incomplete.

### preserve-missing-basketball-statistics/F-19 [P2] closed - A missing value can win a team comparison

**File:** frontend/src/lib/comparisonMath.js:3
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The winner helper treats null as zero. For a missing defensive rating against a rating of 95 it returns the missing side as the winner. Team Quick Compare supplies nullable statistics and highlights the missing value as having the edge (`frontend/src/teams/TeamQuickCompare.jsx:135`). Verified by invoking the shared comparison helper with those inputs.
**Suggested fix:** Use the existing null-preserving conversion and skip the winner highlight when either input is missing.
**Resolution:** Closed by `/audit current` on 2026-12-03. `team-overview-layout.spec.js` passed for a missing defensive rating and a valid zero turnover rate. A browser probe confirmed that a valid zero can win and that ties and missing inputs produce no winner.
