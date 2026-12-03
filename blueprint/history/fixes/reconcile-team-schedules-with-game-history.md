# Fix: Reconcile team schedules with game history

**Type:** Fix
**Status:** verified
**Branch:** `fix/reconcile-team-schedules-with-game-history`
**Fixes:** F-06, F-20

## The problem

Team pages read game history and the scheduled-only list through separate caches. When one response is older, a completed or cancelled game can still appear in the next-game UI. When the schedule is newer, an unplayed row in older history can be sent to the “Not played” archive solely because it is absent from the schedule. The audit reproduced both response orders using 2026 Real Madrid game 139. F-06 remains `fixed` until the team page also handles this mismatch.

## The fix

Derive one schedule for the team page from the existing scheduled response and game history, matched by game code within the current season. Exclude any game that history confirms was played or cancelled. A confirmed season cancellation excludes all its remaining fixtures. Keep valid schedule entries in API order, including any that history has yet to load.

Classify a history row as archived and unplayed only when the game status says it was cancelled or season context confirms it was never played. A row that is missing from the scheduled response alone stays unclassified until more data is available. Keep played results and known cancelled fixtures accessible when the schedule request fails, with a retry for the schedule and an unknown Remaining figure when the schedule is unavailable. Use the current data and queries for this reconciliation.

## Build steps

- [x] **Reconcile team fixtures before rendering schedule and archive views.** Use the same schedule in the header, Overview upcoming list, next-opponent comparison, Remaining figure, and Games tab. Preserve the season-wide scope of the header and Overview and the phase scope of Remaining and the Games tab. Keep played scores under Latest results and cancelled games in their labelled archive panel. Done when a game has one consistent classification across the team page in both stale-response orders, and historical cancellations and valid current fixtures remain accessible in their respective views.

## Verify

- Use targeted browser fixtures to return an older schedule alongside history with a final score or cancellation. Confirm the game is absent from every next-game view and the Remaining count. Confirm a genuine next game from the same response still appears.
- Return an older history row awaiting a result alongside a schedule that omits it. Confirm the row is absent from the archive panel. Simulate schedule failure and confirm played results and explicit cancellations remain accessible, Remaining is unknown, and Retry is available.
- Check the Games tabs for 2019–20 Real Madrid and 2021–22 CSKA. They should show played scores and cancelled fixtures in separate panels.
- Check `/api/health` reports `"target":"local"` before running the relevant team and historical Playwright specs. Run frontend lint and the production frontend build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3013,"specSha256":"9fb22d704a0678fb5879d9f50a737e44f9340ea1ec698161ddd55b67dcc2cb57","branch":"refs/heads/fix/reconcile-team-schedules-with-game-history","head":"20f41acd5c6fee378ad0cf1f562bbb41f8f2637b","baseRef":"refs/heads/master","baseCommit":"20f41acd5c6fee378ad0cf1f562bbb41f8f2637b","sourceTree":"0dc0590b35289cfb541a0975fd75068c66f96d96","absentOptional":[]} -->

## Findings

### reconcile-team-schedules-with-game-history/F-06 [P2] closed - Team profiles show cancelled fixtures as upcoming

**File:** frontend/src/teams/TeamPage.jsx:611
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The team header and overview treat all unplayed games as upcoming. The local API returned six cancelled 2019–20 Real Madrid fixtures and zero scheduled ones. Chromium still showed both Next game and Upcoming games on that team page. Teams with cancelled fixtures in 2021–22 are also affected.
**Suggested fix:** Use the API's scheduled-game filter for upcoming sections and retain the unfiltered history for archived fixtures.
**Resolution:** Closed by `/audit current` on 2026-12-03 after re-reviewing F-20. The team pages now exclude confirmed cancellations across their schedule views. Independent browser checks against the local 2019–20 Real Madrid and 2021–22 CSKA pages confirmed cancellations are archived alongside a separate played-results panel and excluded from Next games.

### reconcile-team-schedules-with-game-history/F-20 [P2] closed - Team schedule and results can disagree across cached responses

**File:** frontend/src/teams/TeamGamesSection.jsx:336
**Found:** 2026-12-03 by /audit (scope: current; lens: quality)
**Why it matters:** The team history and scheduled-only responses can be cached separately. The Games tab uses both as-is, so an older schedule can show a game as Next while newer history shows its score. In the reverse case, a game absent from the schedule but still awaiting a result in older history is labelled Not played. Both cases were reproduced in Chromium by staggering one local response for 2026 Real Madrid game 139.
**Suggested fix:** Reconcile the matched game codes before deriving any next-game or remaining-game view. Exclude confirmed played or cancelled rows from the upcoming selection. Require an explicit cancellation or equivalent season-level evidence before classifying a row as archived and never played. Cover both orders of stale responses.
**Resolution:** Closed by `/audit current` on 2026-12-03. The team page shares one reconciled schedule, and archiving requires a cancelled fixture or confirmed season cancellation. All three Chromium regressions in `team-shooting-games-layout.spec.js` passed against the local backend for older schedule, older history, and failed schedule cases. A browser probe also confirmed API ordering, unmatched valid fixtures, and the season-wide cancellation rule.
