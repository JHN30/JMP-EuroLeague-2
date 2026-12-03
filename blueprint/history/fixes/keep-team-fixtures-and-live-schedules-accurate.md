# Fix: Keep team fixtures and Live schedules accurate

**Type:** Fix
**Status:** verified
**Branch:** `fix/keep-team-fixtures-and-live-schedules-accurate`
**Fixes:** F-06, F-09, F-19

## The problem

- **F-06.** The team profile reads all games, then treats unplayed archive rows as upcoming. Real Madrid's 2019–20 profile showed a next game even though the API returned six cancelled games and zero scheduled ones. The same distinction matters for exclusions in 2021–22. The Games tab and Quick comparison also choose upcoming games from unfiltered history.
- **F-09.** The Live page captures the time once. An open tab can keep saying “No games today” after the viewer's local midnight, or continue waiting and redirect after the 2½-hour cutoff.

## Build steps

- [x] **Use the scheduled fixtures for team-page schedule UI (F-06).** Use the existing team-games endpoint with `status=scheduled` as the source for the header's next game, Overview's upcoming games and next-opponent comparison, and the Games tab's next games. Count only scheduled fixtures for the selected phase's Remaining figure. Keep the unfiltered data for results and archive rows, with cancelled games identified as unplayed and outside the upcoming list. Preserve the header and Overview's season-wide scope and the Games tab's phase scope. A schedule request failure must leave played history usable and avoid a misleading zero Remaining count. Done when cancelled rows remain discoverable without an upcoming label or a next-game badge, and genuine scheduled games still appear in date order.
- [x] **Reevaluate the Live window while the route is open (F-09).** Use a small clock update tied to the mounted page, with an immediate refresh when the viewer returns to the tab. Keep the existing viewer-local calendar-day rule, 2½-hour cutoff, current-season gate, schedule query, and same-tab redirect. Stop readiness polling and ignore late readiness once the window ends. Start each new waiting window with its own readiness check and 90-second fallback timer. Done when the same open page enters the game-day state after local midnight and leaves it after the last eligible game expires, without a reload in either direction. A readiness reply after the cutoff cannot trigger a redirect.

- [x] **Recheck the Live window at redirect time (F-09, reopened).** When readiness arrives, check eligibility again with the actual current time, not the last clock tick, before redirecting; if the window has ended, refresh the page's clock at once so it returns to the schedule. Done when a ready reply that lands after the cutoff but before the next clock tick does not redirect, covered by a clock-controlled test in `live.spec.js`.
- [x] **Keep played results first on the Games tab (F-19).** Latest results lists only played games, latest first, as before this fix. Cancelled and never-played fixtures of the chosen stage go in their own labelled panel ("Cancelled games", or "Not played" when not all are cancelled), shown only when there are any, under Next games. Done when 2019–20 Real Madrid and 2021–22 CSKA open Latest results on their latest scores and their cancelled fixtures remain listed in the separate panel.

## Verify

- On the local database, compare Real Madrid's 2019–20 profile and a 2021–22 profile with cancelled fixtures with a current-season profile that has upcoming games. Cover the header, Overview, and Games tab. Confirm cancelled fixtures remain accessible in the archive and a valid scheduled fixture can still be the next game.
- Extend `live.spec.js` with a fixed timezone and controlled clock. Open Live before midnight with a next-day fixture, cross midnight on the mounted page, and verify the readiness check starts. Advance across the cutoff while readiness is pending and verify that the page returns to the schedule without redirecting. Mock the readiness response and keep the existing healthy redirect and slow fallback tests.
- Check `/api/health` reports `"target":"local"` before running the affected Playwright specs. Run `npm --prefix frontend run lint` and the frontend production build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4152,"specSha256":"5260a4c24a9695b77c3b6950939cbc2d8e91f7be79472e6b2771da3c200a99c1","branch":"refs/heads/fix/keep-team-fixtures-and-live-schedules-accurate","head":"9c2ea70af940d3d0ef2ed927a65d01c7784e0826","baseRef":"refs/heads/master","baseCommit":"9c2ea70af940d3d0ef2ed927a65d01c7784e0826","sourceTree":"7ae68d5dee386e8f9726aa98a5de36b3113cd5fe","absentOptional":[]} -->

## Findings

### keep-team-fixtures-and-live-schedules-accurate/F-09 [P2] closed - Live can redirect after the game window expires

**File:** frontend/src/live/LivePage.jsx:62
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The current-time value never changes, so a tab open across a date boundary or the 2½-hour cutoff never reevaluates its eligibility using the actual time. In a clock-controlled Chromium session the Live page still showed “No games today” after midnight on a game day, then started opening live games after a reload.
**Suggested fix:** Reevaluate at relevant time boundaries and on focus. Add clock-controlled tests for a tab that stays mounted.
**Resolution:** Closed by `/audit current` on 2026-12-03. `LivePage.jsx` checks actual time before redirecting and refreshes the clock immediately if the window expired. The clock-controlled `live.spec.js` test passed with the page still waiting when readiness arrived after the cutoff and before the next tick. Midnight, normal redirect, and fallback checks also passed.

### keep-team-fixtures-and-live-schedules-accurate/F-19 [P2] closed - Cancelled team fixtures displace the latest played results

**File:** frontend/src/teams/TeamGamesSection.jsx:344
**Found:** 2026-12-03 by /audit (scope: current; lens: quality)
**Why it matters:** Mixing never-played fixtures with played games and sorting by date fills the first eight rows of Latest results with cancellations on 2021–22 CSKA. On 2019–20 Real Madrid, six of the first eight rows are cancelled. Users lose the previous default view of recent scores even though those scores are loaded.
**Suggested fix:** Keep played games first in Latest results and put cancelled fixtures in a separately labelled group that remains accessible without displacing played games.
**Resolution:** Closed by `/audit current` on 2026-12-03. The mixed-fixture Playwright test passed. Separate browser checks against the local 2019–20 Real Madrid and 2021–22 CSKA archives each showed eight played rows in Latest results, with cancellations in a distinct panel and no upcoming game rows.
