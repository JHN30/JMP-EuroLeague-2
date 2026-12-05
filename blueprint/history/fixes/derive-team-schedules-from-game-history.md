# Fix: Derive team schedules from game history

**Type:** Fix
**Status:** verified
**Branch:** `fix/derive-team-schedules-from-game-history`

## The problem

The team page loads the club's season twice: the full history (`["team-games", season, club]`) and a scheduled-only copy
(`status=scheduled`, added for F-06). The two answers are cached separately and can come from different moments. That
caused F-20, and `reconcileSchedule` in `frontend/src/teams/teamSchedule.js` was added to work around it.
The second request also brought its own loading and error states and a `scheduleQuery` + `scheduled` prop pair that runs
through `OverviewSection`, `UpcomingGamesList`, `TeamSnapshot`, `TeamQuickCompare` and `TeamGamesSection`.

The second request isn't needed. The backend's scheduled filter (`scheduledCondition`,
`backend/src/db/season-games.ts:148`) is: not played, status not `cancelled`, and the season not cancelled. The history
rows already carry `played` and `status`, and the page already knows the season's status from `useSeasonFormat`. Both
requests use the same limit (100, well above a club's season) and the same ascending order.

## The fix

Classify every history row once, in `teamSchedule.js`, and delete the scheduled-only request:

- **Played**: `game.played`.
- **Not played (archive)**: not played, and the game is `cancelled` or the season is cancelled. Same rule as today's
  `isArchivedUnplayed`.
- **Upcoming**: every other unplayed row, in history order (ascending date, as the API returns it).

The season's status decides the rows that are not played and not marked `cancelled`. Until it is known (the format
request is pending or failed), those rows are neither upcoming nor archived, and the schedule is unknown. That keeps
today's behaviour when the schedule is unavailable:

- No next-game chip in the header.
- Remaining shows `-`.
- The Overview's Upcoming games stays hidden while loading and shows an error with Retry if it fails.
- Quick comparison waits while loading and falls back to the league leader if it fails.
- The Games tab's Next games shows the loading skeleton, or an error with Retry.

Retry now re-requests the season format, not the schedule. Rows marked `cancelled` are certain from the history alone,
so they stay in the archive panel whatever the format request does.

Delete `reconcileSchedule`, `scheduleQuery` and the duplicated prop. Pass the classified games instead. The `GameRow` /
`GameColumn` `unplayed` flag may become the row's class if that reads more directly, but no other restructuring.

Must not break:

- Season-wide scope for the header chip and the Overview's Upcoming games.
- Phase scope for Remaining and the Games tab.
- Latest results lists played games only, latest first.
- The "Cancelled games" / "Not played" panel title and badges.
- The 2019–20 and 2021–22 archives.
- `ComparePlayerOverview`'s own scheduled request is out of scope and stays as it is.

## Build steps

- [x] **Classify the team's games from the history alone.** Replace `reconcileSchedule` with one classifier in
  `teamSchedule.js`. Remove the `status=scheduled` query from `TeamPage.jsx`, and feed every next-game view (header,
  Overview upcoming list, next opponent, Remaining, Games tab) from the classified games, gated on the season status
  as above. In `team-shooting-games-layout.spec.js`:
  - Replace the two stale-order tests with one that checks the team page sends no `status=scheduled` request, and
    that one history with played, cancelled and pending rows puts each row in exactly one place.
  - Point the "without the schedule" test at a failed format request.
  - Drop the scheduled-filter emulation in both team specs' `mockGames`.

  Done when the page makes a single team-games request, every row has one class across the page, and the
  existing team specs pass.
- [x] **Cover the cancelled-season rule on the team page (F-19).** In `team-shooting-games-layout.spec.js`, mock the
  season status as `cancelled` with a history that has unplayed rows not marked `cancelled`. Done when the test shows no
  next-game chip, Remaining `0`, "No games left to play." under Next games and every unplayed row in the "Not played"
  panel, and it passes against the local backend.

## Verify

- Check `/api/health` reports `"target":"local"`, then run
  `npx playwright test team-shooting-games-layout.spec.js team-overview-layout.spec.js cancelled-season.spec.js excluded-season.spec.js`
  from `frontend`.
- In the browser on the local DB:
  - The current season's Real Madrid shows its next game in the header, the Overview and the Games tab, with Remaining
    matching the stage's fixtures.
  - 2019–20 Real Madrid and 2021–22 CSKA show no next game, Latest results on their latest scores, and their
    never-played fixtures in the archive panel.
- Run `cd frontend && npm run lint` and `npm run build`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4891,"specSha256":"b2a0b9676daeb6ddbc7273cba129b6edfd9fb60b6cce0dd63bd414de68e3f347","branch":"refs/heads/fix/derive-team-schedules-from-game-history","head":"5b0e88ed795165f622b1dd76e0ff0cd0a3b6b00b","baseRef":"refs/heads/master","baseCommit":"5b0e88ed795165f622b1dd76e0ff0cd0a3b6b00b","sourceTree":"7befdc56e2498171d941c214160eed1ec388dcb5","absentOptional":[]} -->

## Findings

### derive-team-schedules-from-game-history/F-19 [P2] closed - The team page's cancelled-season rule has no test now that the frontend owns it

**File:** frontend/src/teams/teamSchedule.js:13
**Found:** 2026-12-05 by /audit (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The rule that a cancelled season owes no games moved from the backend's `scheduledCondition` (asserted at API level in `cancelled-season.spec.js:52`) into `classifyTeamGames`. No browser test drives the team page with a cancelled season status. The new tests only cover a game whose own status is `cancelled` and a failed format request. If the `seasonCancelled === true` branch regressed, 2019–20 team pages would list the 54 unplayed rounds as Next games, Upcoming games and Remaining with no failing test. The spec's manual check of 2019–20 Real Madrid was not run either.
**Suggested fix:** In `team-shooting-games-layout.spec.js`, add a test using the existing `mockStatus(page, code, "cancelled")` with a history row that is unplayed and not `cancelled`. Assert no next-game chip, Remaining `0`, "No games left to play." under Next games, and the row in a "Not played" panel with the "Not played" badge.
**Resolution:** Fixed on 2026-12-05 by /implement: `team-shooting-games-layout.spec.js` now has "a cancelled season owes no games", which mocks the season status as `cancelled` with three unplayed rows that carry no status of their own. It checks Remaining `0`, no next-game chip or Upcoming games, "No games left to play." and all three rows in the Not played panel with their badges. It passed against the local backend. Closed by `/audit current` on 2026-12-05: the test waits for Remaining `0`, which only appears once the mocked `cancelled` status has been applied (it reads `-` before), so the checks after it see the settled page. It covers the season-wide views (chip, Upcoming games), the phase views (Remaining, Next games) and the Not played panel with its badges. A regression in the `seasonCancelled === true` branch would show Remaining `3` and fail. No new defect in the test.
