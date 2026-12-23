# Feature: Other fixture views

**From build-plan:** feature 42m
**Build attempt:** 1
**Status:** verified
**Branch:** feature/other-fixture-views
**Integration branch:** live

## Goal

A fan following a club, comparing opponents, checking the season or viewing a postseason matchup can see the reported score, period and clock and open the exact game. A live lead never becomes an official win, series result or change in standings.

## Design reference

Use the existing team chip and schedule rows, Compare fixtures and game actions, Season Overview summary, and Postseason game lists. Match 42l's Home and Games typography, status wording and score hierarchy. Keep the existing primary actions. Where a row already opens a comparison, put the game link beside it as a separate accessible control. Use the site's theme tokens, compact layouts, skeletons, visible focus, reduced motion and strict LazyMotion conventions.

## In scope

- Current EuroLeague season in the same automatic development preview as 42l. Show Header summaries only for actual eligible fixtures in view. Open Game Detail via the existing game address with the development marker added by the app.
- Team Overview's Next game chip and Upcoming games list, and the team's Games tab within its existing phase and list selection. The same game may appear twice.
- Compare's upcoming team fixtures and the selected fixture's game action. Keep picking a fixture, home club first, custom comparisons and head-to-head navigation.
- Season Overview has recap data and no general upcoming list. Add a compact game-time section near the summary only for relevant fixtures in the active window or a known final awaiting publication. Reuse existing schedule data and Home's bounded upcoming query. Keep the normal recap unchanged on quiet days.
- Postseason's Games that move the bracket and actual games in the selected matchup detail. Preserve the Compare destination for unplayed games, published game links, club paths, projections and competition context.
- Preserve route, query, selection, scroll and focus on return from the game, including when a report is published while open.

## Out of scope

No new score service, database, dependency, credential, public API or route. No full-season discovery for live coverage, player suggestions as score watchers, generic team-pair matching, new bracket predictions or changes to official records. No new diagnostics, hosting rehearsal, cutover or legacy service removal. Leave 42n and 42o separate. No real feed, remote service changes, push or deployment.

## Build loop

After approval, start from clean local `live` on the recorded feature branch. Leave `master` available for fixes. Build in order, verify each step and present one feature review packet. No checkpoint commits. Apply regular quality gates, including independent review if sensitive or unusually broad work emerges. Leave the work commit, archive and approved integration into `live` to `/complete`.

## Build steps

- [x] 1. Trace the actual rendered row, query shape and navigation for each surface before wiring it. Extend the existing fixture hooks only where necessary for compact rows, duplicate placements, links beside buttons and return to the original control. Preserve Home, Games and direct native entry. **Done when** client checks and intercepted browser tests show that two visible copies share one game selection, hiding either keeps the other active, hiding both removes demand, and activating one opens just one full stream. The original focused placement can be distinguished from another copy.
- [x] 2. Connect Team Overview and team Games to the classified schedule. Preserve the next opponent, home or away context, dates, order, current phase, list limits, history and margin strip. Label scores so the club's points are clear when it is the visitor. Leave cancelled, postponed, unplayed and unknown schedule states distinct. **Done when** Playwright proves the chip and list agree for a road game, switching phase or tab drops hidden keys, no past or unavailable game starts demand, and keyboard return restores the correct team view and control.
- [x] 3. Connect the upcoming Compare rows and selected game context. Keep the row's existing comparison action. Add a distinct game link for a live fixture and use the existing game action in the opened comparison. Check the selected game belongs to this season and pairing before showing a score, including swapped teams. Preserve shared URLs and the head-to-head action. **Done when** browser tests exercise selecting a matchup, opening the game and returning, changing the pair, a stale game parameter and a custom comparison. An unrelated pairing, player picker or historical comparison makes no live request.
- [x] 4. Add the compact current-season section to Season Overview. Check which already loaded phase fixtures are usable, reuse the exact bounded Home schedule query for uncovered fixtures and deduplicate by game key. Recheck at clock boundaries. Show the scheduled time, pregame or awaiting state before confirmation. Keep the section independent of the summary's loading and retry logic. **Done when** controlled browser time proves quiet days, historical recaps and offscreen rows produce no Header demand, a visible fixture opens at the five-minute boundary, and a delayed or corrected score never changes the phase story, Defining games, scoring trend, season numbers or champion.
- [x] 5. Connect the existing Postseason race list and selected matchup's dated games. Verify which remaining-game and series rows retain status, game identity and actual home and road clubs. Preserve needed fields when mapping existing queries. Use only real fixtures, never derive a game from projected bracket participants or a pair alone. Preserve series order, seeds, winners and current comparison links. **Done when** deterministic browser fixtures cover a qualifying race game, a multi-game series with reversed home court, a projected slot, a corrected lead and a published result. Selection changes release old demand. Provisional points cannot affect series wins, qualification, paths, advancement or champion.
- [x] 6. Verify handover, fallback and the development boundary together. **Done when** the root build, client checks, focused lint and relevant local Playwright specs pass. Exercise keyboard and modified clicks, focus and scroll return after publication, zeroes, overtime, long names, stale and failed data, simultaneous placements, document hide and release, both themes and reduced motion at 320, 390, 768, 1024 and wide desktop widths. Check for overflow and score-related layout shifts. Confirm ordinary production links, no new production live demand and the existing external Live handoff with an intercepted destination.

## Files / areas

- `frontend/src/live/useFixtureScores.js`, `fixtureStatus.js`, `gameDay.js`, `useGameClock.js`, `useLive.js`, `useCardReturn.js`, `client.js` and `scores.js`. Reuse 42l. Touch the client only for a demonstrated gap.
- `frontend/src/games/GameDetailPage.jsx`, `frontend/src/lib/pagePaths.js` and existing BackLink and history handling. Check the current Home and Games origin allowlist and the fallback to Live.
- `frontend/src/teams/TeamPage.jsx` (NextGameChip and UpcomingGamesList), `TeamGamesSection.jsx` (GameColumn and GameRow), `teamSchedule.js`.
- `frontend/src/comparisons/CompareFixtures.jsx`, `useUpcomingRound.js` and their actual callers. Inspect how the selected game and team order are resolved before changing actions.
- `frontend/src/season/SeasonOverviewPage.jsx`, existing schedule query in `frontend/src/dashboard/UpcomingGames.jsx` and relevant shared query options. Keep `phaseStoryResults.js` and official aggregates independent.
- `frontend/src/postseason/PostseasonPage.jsx` (fetchRemaining and selection), `NextGamesPanel.jsx`, `MatchupDetail.jsx`. Check `bracketModel.js`, `backend/src/db/season-games.ts` and the existing season responses as read-only contract references.
- Existing component styles and narrowly scoped `frontend/src/index.css` rules only where needed. Focused coverage in `frontend/e2e/` and `frontend/scripts/check-live-client.mjs`.

## Data / contracts

- Public read-only views. Resolve the current season from the site. Normalize EuroLeague year and positive numeric game code with the existing key helper. Validate the season, game and participating sides against actual fixture data. Preserve local and road order independently of the viewer's club, Compare order or series order. Do not use list index, team names, a club pair or URL input alone as identity. A missing or conflicting identity, invalid date, unknown season, cancelled or completed season, unavailable game or published result cannot start collection. A real zero is a score. Missing values remain unknown.
- Use existing schedule queries and stable TanStack Query keys. Reuse the site's public Header endpoint `GET /api/live/games` with existing season and games parameters, ten-game batch bound, shared cancellation, expiry and retry rules. Keep score display separate from the canonical schedule, comparison inputs, official results and bracket models. Do not download details, archives or seven-source data for lists. Do not add per-row requests, timers or a separate poller.
- Observe actual rendered controls. Count each visible placement independently and deduplicate at the client. CSS-hidden copies, offscreen or collapsed rows, inactive tabs, unselected matchups, unmounted views and hidden documents cannot maintain active demand. Respect offline and page lifecycle handling. Re-evaluate after schedule changes, tip minus five minutes, local midnight and return to the tab. Preserve active games across midnight.
- The server owns eligibility, highest demand across viewers, immediate upgrade, 60-second downgrade grace, Header cadence, correction rates, ten minutes of final corrections, six-hour stop without a final, rate limits, 403/429 halt and idle shutdown. A list cannot wake the external service. Only an opened eligible game may use the existing full stream. No changes to storage, leases or warehouse data.
- Reuse reported phase, period, clock and score only. Never estimate live status or run a simulated clock. Preserve the last trustworthy score with a delay notice on stale, missing, malformed, partial, denied or failed responses. Accept newer corrections in either direction and ignore obsolete results. Distinguish pregame, awaiting update, finalizing and final. A known final can bridge publication lag. Published warehouse results take precedence and end live demand without rewriting official totals or marking provisional leaders as winners.
- Retain existing page skeletons, empty, cancelled, partial, error and retry states. Schedule information and ordinary actions remain useful if coverage fails. A failed optional schedule lookup must not hide the recap. Use safe React text, existing path builders and validated same-season internal origins. Avoid arbitrary return URLs, nested interactive elements, duplicate tab stops, raw provider errors and announcements on every tick. Preserve deep links, canonicalization and browser history. If a placement disappears, focus a meaningful surviving heading or control.

## Testing

No declared Verify or unit-test command. During implementation run `npm run build`, `node frontend/scripts/check-live-client.mjs`, and focused frontend ESLint. Use fixed or advancing clocks and intercepted schedule, Header, stream and publication responses. Assert requested keys, release and stream counts. Include deterministic postseason data so coverage does not depend on a qualifying matchup in the local snapshot.

Before each browser run confirm `/api/health` reports `target: local`. From `frontend` use `npx playwright test` with the new coverage and relevant files including `live-fixtures.spec.js`, `live-native.spec.js`, `team-overview-layout.spec.js`, `team-shooting-games-layout.spec.js`, `compare.spec.js`, `compare-team-layout.spec.js`, `overview-sections.spec.js`, `overview-layout.spec.js`, `postseason.spec.js`, `postseason-layout.spec.js`, `detail-back-links.spec.js`, `back-link-scroll.spec.js`, `historical-era-pages.spec.js` and `responsive.spec.js`. Include relevant grouped and cancelled season coverage. Follow the repository's wider-suite rule for shared changes. Report any reproduced baseline failures separately. Never weaken an assertion to hide a regression.

## Notes for the AI

Preserve the 42l development preview boundary until 42o. Verify data shape and existing primary interactions before editing. Reuse working components and hooks. No real environment file access. The planning pass starts no server and runs no implementation tests. Archive at `blueprint/history/features/42m-other-fixture-views.md`.

## Verification results

- Passed `npm run build`, `node frontend/scripts/check-live-client.mjs`, focused ESLint on the changed frontend and test files, and `git diff --check`.
- Local Chromium with `/api/health` reporting `target: local`. From `frontend`, `npx playwright test --output=test-results/42m-all --workers=3` had 495 passes and 3 failures. All 185 tests in the 22 relevant files passed, including all 19 in `live-fixtures.spec.js`. The race layout test uses a scheduled sixth-versus-seventh fixture and real local standings so the test has a qualifying game regardless of the round.
- The three failures were in `player-career-layout.spec.js`. Reproduced the unavailable `/2025-26/players/TGB` and `/2025-26/players/006760` pages on an in-memory build of unchanged `live` at `f2e2d0e`. The same players under `/2025/` had the Season by season tab. Those tests and routes are unchanged.
- Intercepted fixtures covered duplicate placements, offscreen and collapsed controls, shared Header demand, one active stream, modified clicks and keyboard return, scores for the road club, the opening boundary, a corrected lead, denial, publication, projections and actual series with reversed home court. Reviewed both themes and reduced motion with compact row screenshots and click checks at 320, 390, 768, 1024 and 1440 pixels. At 320px the team list, both Compare controls and Overview held their position and height through 0-0 to 108-110.
- A local production build check found no native links or live requests on the affected pages. The existing Live tab reached the intercepted handoff. No real game-night data or external service wake was used for these checks.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":14604,"specSha256":"be2cb89facecd18e2f70e83a9e9f2fcfe508b8195f100154e8d80dc2bf9fdb0f","branch":"refs/heads/feature/other-fixture-views","head":"f2e2d0e5f678d3048f9a135dae1a021fa2d0ed99","baseRef":"refs/heads/live","baseCommit":"f2e2d0e5f678d3048f9a135dae1a021fa2d0ed99","sourceTree":"19e7785e80d68f3d8a90d7f20fda269f8d7ef6e7","absentOptional":[]} -->
