# Feature: Home, Games and navigation

**From build-plan:** feature 42l
**Build attempt:** 1
**Status:** verified
**Branch:** feature/home-games-and-navigation
**Integration branch:** live

## Goal

Let a fan see the reported score, period and clock on Home and Games and open that exact game. A visible fixture can request a score. A round summary or navigation indicator can display confirmed coverage without keeping the collector running.

## Design reference

Keep the site's current Upcoming games row, round status line, Games fixture cards and desktop and mobile Live links. Use the native Live card's state labels and score hierarchy within these layouts. Keep club identity, scores and status legible in both EuroLeague themes. Use existing Tailwind and DaisyUI tokens, the app's motion conventions and reduced-motion support.

## In scope

- The current EuroLeague season's Home Upcoming games cards and round line, Games fixtures in the selected phase, round, stage or group, and a passive Live indicator on desktop and mobile.
- Reuse the existing development preview boundary from 42f through 42k. In development, relevant current-season links use the native destination automatically. Keep the external production Live destination and normal production game links through 42o. Never claim an estimated count as live when confirmed coverage is absent.
- Preserve the existing route, query selections, keyboard focus and return path when a fan opens a game and comes back. Keep the Live list's own Back behavior.

## Out of scope

Other fixture surfaces in 42m, game-night tools and readiness work in 42n, and cutover in 42o. No new data providers, endpoints, database changes, credentials, dependencies, production activation, service wake requests, pushes or deployment. Do not change official results, standings, bracket outcomes, current-round selection or scheduled game ordering based on provisional scores.

## Build loop

After approval, create the recorded branch from clean local `live`. Keep `master` available for fixes. Build in order, verify each step, then present one feature review packet. No checkpoint commits. Apply the regular quality gates, including independent review if the implementation becomes sensitive or unusually broad. Leave final commit, archive and local integration to `/complete` with approval.

## Build steps

- [x] 1. Share score eligibility, visibility and presentation rules. Reuse the existing Live hooks, clock boundaries, client and card observation pattern. Keep display-only subscribers separate from demand. Add a passive way to read confirmed keys from the same client if needed. Verify that subscribing, unsubscribing or rerendering a passive consumer cannot delay a fresh game, change the active selection or open a connection. **Done when** deterministic client checks prove one deduplicated selection, passive reads with zero requests, immediate upgrade to a single open-game stream and release on hide, removal or navigation. Test stale, corrected, scheduled and terminal summaries.
- [x] 2. Integrate Home's Upcoming games using its existing shared MatchCard. Preserve the Latest scores usage, form, standings, featured game, meeting information, collapse control and card order. Confirm the rendered card element can be observed without adding a second link. Use the schedule before coverage and the live score and status when confirmed. **Done when** Playwright shows the right teams, period, clock, corrected score and delayed state. Scrolling and expanding or collapsing the mobile list change only the visible eligible keys. Home alone never requests a detailed snapshot or stream.
- [x] 3. Integrate the Games cards within the existing filtered day groups. Keep phase, round, stage and group URLs, local dates, undated fixtures, venue and available team context. Preserve the published card's winner, overtime, forfeit and top-scorer behavior. Never style a live leader as the final winner. **Done when** browser fixtures prove selected visible games alone request scores, changing the selection releases old keys, excluded fixtures stay quiet, and a warehouse result replaces a provisional score without showing a false Preview action.
- [x] 4. Connect both card surfaces to Game Detail using the existing game path helper and native preview routing. Verify the actual Back link and navigation state before choosing how to retain the originating page, query, scroll and focused card. Preserve canonicalization, ordinary deep links, modified clicks and the Live list as the fallback for direct native entry. **Done when** browser tests open a card from each surface, preserve the game through the published report, and return to the original list and filters without a second stream or a forced detour through Live.
- [x] 5. Replace the two-hour estimate in Home's round line. Count unique confirmed in-progress games in that round only, distinguish partial knowledge from a complete round count and omit the count with no confirmation. Preserve localized starts, played totals, next-tip wording, season states and the separate Follow live link. Add a passive indicator to both Live navigation entries using known current-season coverage. **Done when** Home round-status and navigation tests exercise zero, one, multiple, partial, delayed and final cases. A cold navigation render, opening the menu, and unrelated or historical browsing create no live requests. Leaving the last card never keeps its game alive for the indicator.
- [x] 6. Verify the integrated experience and preview boundary. **Done when** the root build, focused lint, client checks and relevant local browser specs pass. Review both themes at 320, 390, 768 and 1024 pixels and a wide desktop size. Check visible focus, keyboard activation, accessible score and status wording, long team names, overtime, reduced motion and absence of page overflow or layout jumps. Confirm production keeps its external handoff and no new native demand.

## Files / areas

- `frontend/src/dashboard/Dashboard.jsx`, `roundStatus.js`, `UpcomingGames.jsx`, `RecentResults.jsx` (shared MatchCard) and existing query options in `homeQueries.js`.
- `frontend/src/games/FixturesPage.jsx`, `GameCard.jsx`, and the return behavior in `GameDetailPage.jsx` and `frontend/src/live/NativeGame.jsx` where needed.
- `frontend/src/season/sections.js` and its desktop and mobile renderers. Trace both consumers before editing. Reuse `frontend/src/lib/pagePaths.js`, BackLink and the site's history conventions.
- `frontend/src/live/gameDay.js`, `useGameClock.js`, `useLive.js`, `client.js`, `scores.js`, `LiveCards.jsx` and `LiveMatch.jsx`. Keep the existing Live list and detail subscription behavior intact. Restrict any card styling to the relevant selectors in `frontend/src/index.css`.
- `frontend/scripts/check-live-client.mjs` and the focused specs under `frontend/e2e/`.

## Data / contracts

- Public read-only data. Resolve the default season from the site. Normalize year and numeric game code with the existing game key helper. A missing or mismatched identity, unavailable season, invalid time, cancelled season, cancelled or postponed fixture, or published result cannot start demand. Keep historical and special season formats intact.
- Only eligible cards visible in the viewport and visible document request Header summaries. Exclude CSS-hidden, collapsed, unmounted, filtered and offscreen cards. Respect the existing offline, page lifecycle and visibility handling. Recheck on return, changed tip-off, tip-off minus five minutes, local midnight and the safety boundary. Keep active games across midnight. No full-season scan to populate a count.
- Reuse the shared TanStack Query selection and existing `GET /api/live/games` season and games parameters, ten-game batch bound, cancellation, freshness and retry handling. Preserve the one full stream for the open game. The server owns eligibility, highest demand across viewers, the 60-second grace period, rate limits, the 403/429 halt and idle shutdown. Header normally updates every 15 seconds. Preserve the ten-minute final correction window, slower correction polling and six-hour limit without a final. A client must not extend them or add its own polling loop.
- Count a game only while its current valid summary confirms in-progress play and is neither scheduled, delayed nor done. Never infer play from elapsed time, a score alone, or the legacy redirect window. Show partial counts as confirmed coverage only. Navigation may indicate known activity without promising a league-wide total. Omit the indicator when coverage is unknown or stale. Its accessible name must convey the state without relying on color or announcing every clock tick.
- Display reported values only, including real zeroes and overtime. Never synthesize a running clock. Keep unavailable fields distinct from zero. Show pregame, awaiting update, finalizing and final honestly. Preserve the last trustworthy score with a delay notice on failed, stale or partial responses. Accept newer corrections, including a lower score. Ignore obsolete route or season responses. Reuse a known final during publication lag. Published warehouse data wins. Do not fetch full archives for cards.
- Preserve existing loading skeletons, empty, cancelled, partial and error or retry states for page data. A denied, missing, malformed or failed live response leaves working schedule data and links available. Use safe React text and existing route builders, no raw HTML or provider error details. Keep one keyboard-accessible link per card, visible focus and an accessible label for score, status and available game time.

## Testing

No declared Verify or unit-test command. During implementation run `npm run build`, `node frontend/scripts/check-live-client.mjs` and focused frontend ESLint. Use fixed clocks and intercepted Header and stream responses, including request assertions and a test that the passive indicator cannot initiate or prolong polling. Keep the existing legacy redirect tests meaningful.

Before every browser run require `/api/health` to report `target: local`. From `frontend`, use `npx playwright test` with the relevant files. Cover `home-round-status.spec.js`, `home-layout.spec.js`, `games-layout.spec.js`, `live-native.spec.js`, `live.spec.js`, `detail-back-links.spec.js`, `back-link-scroll.spec.js`, `season-status.spec.js` and `responsive.spec.js`. Include historical coverage and run the wider suite if shared navigation changes reach many pages. Replace obsolete estimate assertions with confirmed and unavailable cases. Do not use real game traffic for these checks.

## Notes for the AI

Keep the pre-cutover development marker automatic. Confirm that the shared card and both navigation renderers preserve unrelated consumers and do not trigger background demand. No real environment file access. Archive on completion at `blueprint/history/features/42l-home-games-and-navigation.md`. The planning pass did not start a server, run implementation checks or change branches.

## Verification results

- Passed `npm run build`, `node frontend/scripts/check-live-client.mjs`, focused ESLint on the affected frontend code and tests, and `git diff --check`.
- With local database health confirmed, all 157 tests in the final focused Chromium run passed. From `frontend` the command was `npx playwright test live-fixtures.spec.js live-native.spec.js live.spec.js home-round-status.spec.js home-layout.spec.js home-form-chart.spec.js games-layout.spec.js detail-back-links.spec.js back-link-scroll.spec.js season-status.spec.js responsive.spec.js historical-era-pages.spec.js phone-menu.spec.js cancelled-season.spec.js excluded-season.spec.js grouped-postseason.spec.js grouped-direct-final-four.spec.js grouped-thirty-two.spec.js --output=test-results/42l-final --workers=3`.
- Checked both themes at 320, 390, 768, 1024 and 1440 pixels with reduced motion. An advancing test clock verified no Header before five minutes to tip, the opening request, a reported 0-0 at midnight and release by the safety boundary. The 320px Home card with long club names retained its height and position through pregame and the first score. Keyboard activation, focus return and the accessible score were checked.
- The built production app made no live requests on Home or Games and used ordinary game links. Its Live tab reached the intercepted external handoff. No external service was woken for this check.
- The wider run had 481 passes and 8 failures. Four passed on rerun after correcting the featured card URL parser and an ambiguous historical Home test selector, and rerunning two timeouts. Four remain outside 42l, reproduced against unchanged local `live` at `eb648b2`. Three player career tests use unavailable `/2025-26/players/...` paths. The postseason layout test requires a qualifying bracket game where the local data returns none. No changes to these features or their tests.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":13023,"specSha256":"3f95647738700cd919af0694e5d0931094ace37a19c8205618f68202b097d93c","branch":"refs/heads/feature/home-games-and-navigation","head":"eb648b2c5a0ca5111b3d3d3faa4e497af888cfbc","baseRef":"refs/heads/live","baseCommit":"eb648b2c5a0ca5111b3d3d3faa4e497af888cfbc","sourceTree":"673f1197369b7dde9caf74ea91e6f0257fc47ff7","absentOptional":[]} -->
