# Feature: Live page and scoreboard

**From build-plan:** feature 42f
**Build attempt:** 1
**Status:** verified
**Branch:** feature/live-page-and-scoreboard
**Integration branch:** live

## Goal

A fan can see which current-season EuroLeague games are live, open a game at its existing address, follow the score on any screen and return to the same card. Keep the public Live handoff working until 42o.

## Design reference

- Use the sibling JMP Live demo as the interaction reference. Inspect `../jmp-euroleague-live-demo/frontend/src/components/GamesHome.tsx`, `NextGameDay.tsx`, `Scoreboard.tsx` and `../jmp-euroleague-live-demo/frontend/src/App.tsx` for grouped cards, team and score hierarchy, game state, the compact score and return focus.
- Use this site's page header, panels, game cards, crests, type, spacing and theme tokens. Retain season, phase and round context. Use tabular scores, text labels alongside color, clear focus and readable contrast in both themes. Keep the existing site navigation. Adapt the demo to the site without importing its shell, global CSS or router.
- Support 320px upward with the site's 640px and 1024px breaks. Respect reduced motion. Avoid layout jumps, expensive blur and constant score animations. Use `m` inside the existing strict LazyMotion boundary if motion is needed.

## In scope

- A development-only preview on the existing current-season Live and game paths. In development, both the Live tab and mobile menu open the preview automatically. Production and direct unmarked Live addresses retain the external handoff, wake checks and theme.
- A viewer-local game day with confirmed live games first, upcoming games by tip-off and finished games. Include games still active across midnight. Keep delays, pending results, postponements and cancellations explicit. A quiet day shows the upcoming round when available.
- A full scoreboard and compact pinned version for the open game. Support direct entry, refresh, keyboard navigation, browser history, a return link and focus restoration.
- Reuse 42d and 42e. Prove demand, data states, interaction and responsive behavior using controlled local fixtures.

## Out of scope

- Dashboard, Overview, analysis tabs, detailed game facts and replay tools belong to 42g–j and 42n. Do not add empty tabs or placeholder controls.
- Full preview-to-report handover, warehouse publication recovery and stale preview reconciliation belong to 42k. Home, Games, navigation indicators and other fixture integrations stay in 42l–m.
- No public cutover, new production URL, service configuration, migrations, collector changes, external requests in tests, deployment or merge to master.

## Build loop

Start from clean `live` after spec approval. Use the branch above for this feature only. Keep the app working and verify each step. Review the feature as one packet with checkpoint commits disabled. Use the configured regular quality gates. `/complete` creates the final feature commit and requires approval for local integration into `live`. Leave `master` available for fixes.

## Build steps

- [x] 1. Establish the preview boundary and a deterministic local test fixture. Use Vite's development guard plus `?native=1` on `/:seasonCode/live` and on the existing `gamePath` address. Keep the marker through canonicalization and native preview links. Reuse the default-season check and the site's year-only route convention. Keep normal routes active when the preview is off. **Done when** focused Playwright checks show the current-season preview shell loads without the external URL or readiness requests, an older Live address resolves to the current season, historical game pages stay unchanged, and the existing Live redirect tests and production build pass.
- [x] 2. Derive the list from the season schedule with a controllable clock. Verify the actual games response, pagination and status filters before composing existing queries. Cover the full local day including finished and postponed rows and still-active games from the preceding day. Use the next scheduled phase and round for quiet days. **Done when** fixed-time tests cover local midnight, several games at once, equal tip-offs, undated and postponed fixtures, all games finished, no games today, no remaining round and a schedule error. No eligible fixture means no native live request.
- [x] 3. Render the native list using the shared score hook only for visible, eligible cards. Move cards by confirmed state without losing identity or keyboard focus. Show loading skeletons, retries, partial coverage and delay notices within the page. **Done when** intercepted browser responses demonstrate live-first grouping, upcoming tip-off order, finished scores, a changed tip-off, one unavailable game beside a working one and the quiet-day fallback. Verify visible cards share summaries, offscreen cards release demand and the list opens no detailed stream.
- [x] 4. Open the selected game's scoreboard through the canonical game link. Validate the season and game against the existing fixture before subscribing. Show both teams, crests or readable fallbacks, score, phase, period or overtime and clock when known. Use fixture context for pregame, delayed and unavailable states. Keep already published games on the existing report. **Done when** opening a card, pasting a direct link and refreshing identify the same game. Browser fixtures prove the open game alone requests detail, corrections can lower a score, missing scores stay unknown, and changing games or leaving releases the old subscription. Invalid, cancelled, postponed and historical games create no live demand.
- [x] 5. Add the compact score below the site header on phones and tablets when the main scoreboard scrolls out. Use the same view for both displays. Make it a keyboard-operable return to the main scoreboard that moves focus before the compact row disappears. Restore the originating card on Back by game key after the list renders. **Done when** Playwright verifies scroll, resize, keyboard activation, Back and Forward, reordered or removed cards and direct-entry fallback. The compact score never covers navigation or focused content, never opens a second stream and stays absent on desktop. Verify with a scrollable test fixture if the initial game page is short.
- [x] 6. Finish responsive and regression verification. **Done when** the focused native and legacy Live tests, relevant game-route tests, responsive checks, targeted lint, existing client exercise and root build pass. Review both themes at the widths below, record evidence and identify any remaining hosted or game-night checks separately.
- [x] 7. Point the desktop and mobile Live navigation at the native preview in development. **Done when** both links include `?native=1` in development, the unmarked route still passes redirect checks and the production build keeps its current Live address.

## Files / areas

- `frontend/src/season/sections.js`, `NavBar.jsx` and `SiteMenu.jsx` for the development Live destination.

- `frontend/src/App.jsx`, `frontend/src/season/SeasonLayout.jsx`, `frontend/src/season/useDefaultSeasonCode.js` and `frontend/src/live/LivePage.jsx` for existing routing and season boundaries. Keep `frontend/src/live/liveWindow.js` scoped to the old handoff.
- `frontend/src/live/` for native list, grouping, scoreboard and compact score. Reuse `useLive.js`, `scores.js`, `client.js` and `stream.js` as the transport boundary.
- `frontend/src/lib/api.js`, `frontend/src/comparisons/useUpcomingRound.js`, `frontend/src/dashboard/UpcomingGames.jsx`, `frontend/src/games/GameCard.jsx` and `frontend/src/games/GameDetailPage.jsx` for fixtures, existing card patterns and game entry.
- `frontend/src/lib/pagePaths`, `BackLink`, `historyTrail`, `ScrollToTop.jsx`, `AsyncState`, `PageHeader`, `Panel`, `Crest` and `frontend/src/index.css` as relevant. Keep any new behavior local to this preview.
- `frontend/e2e/live.spec.js`, new focused `frontend/e2e/live-native.spec.js`, `frontend/e2e/responsive.spec.js` and `frontend/scripts/check-live-client.mjs`.

## Data / contracts

- Public read-only EuroLeague data. Resolve the current season from the site. Use existing path helpers and numeric game identity, normalized as `EYYYY:game` by 42e. The preview marker only selects development UI. Never allow URL values to authorize collection, specify upstream addresses or override fixture eligibility. Production ignores the marker.
- Use the season API for schedule, team identity, local tip-off, status, round and published results. Keep query keys consistent with all filters and pagination. The old ten scheduled rows and 2½-hour redirect estimate cannot establish today's complete list or live status. Reuse the upcoming-round query pattern, filtering out games already played or unavailable to play. Avoid unbounded reads or recurring schedule requests on idle pages.
- Use the viewer's calendar day and UTC instants for elapsed time. Re-evaluate at relevant boundaries and on visibility return without requiring a reload. Keep an active game across midnight. Group by confirmed state with stable game keys and deterministic tie-breaking. Keep an all-finished day visible. If today's only fixtures are postponed or cancelled, preserve their status alongside any useful upcoming fallback. No fabricated start times or scores.
- Use `useLiveScore(season, game, visible)` for eligible visible cards and `useLiveGame(season, game, open)` only for the selected eligible game. Do not create another polling loop, EventSource or score cache. Use React Router links and native visibility observation. Passive, hidden and unmounted views release demand through 42e. Respect the five-minute opening, 60-second grace, ten-minute final corrections, six-hour missing-final limit and server-side halt. The backend owns definitive eligibility, timing, shared collection, freshness and recovery.
- Display reported score, period and clock without extrapolation. Preserve real zeroes. Interpret waiting, pregame, in-progress, finalizing and final separately. A scheduled time passing, a missing clock or a stopped stream alone cannot prove live or final. Preserve trustworthy values with the client's delay notice. Prefer an available published result. A failed live feed must leave schedule and site navigation usable.
- Keep the list usable on partial failures. Distinguish a successful empty response from missing or failed data. Show labelled skeletons only without content, scoped retry for failed reads, safe unavailable or invalid-game messages and a working way back. Render team names and source text as text. Never expose raw errors or serve HTML from a feed.
- Use normal link semantics, the existing history-aware back behavior and a preview Live fallback for direct entry. Restore focus without overriding the browser's saved scroll position. If the card disappeared, focus the list heading. Avoid focus theft during score updates and announce meaningful status changes without reading every clock tick.

## Testing

- No project Verify or unit-test command is declared. Run `npm run build` from the root and `node frontend/scripts/check-live-client.mjs`. Run focused ESLint on changed frontend files. Use the existing Playwright harness for new list and interaction cases.
- Before browser work verify `/api/health` reports `target` equal to `local`. From `frontend` run `npx playwright test live.spec.js live-native.spec.js responsive.spec.js` plus applicable existing game-route specs by filename. If the implementation changes shared routing behavior across pages, use the broader suite required by project instructions.
- Control time, time zone, visible cards, season data, summaries and stream events locally. Intercept requests before navigation, including legacy wake checks. Assert request counts, URLs and cleanup, including no traffic to the demo, upstream providers or Neon. Cover stale snapshots, corrections, late joins, disconnected and hidden tabs, recovery, blocked requests and returning after midnight.
- Inspect 320, 390, 640, 768 and 1024px plus desktop in light and dark themes. Check long team names, three-digit scores, overtime, missing crests, focus indicators, reduced motion, header offsets, horizontal overflow and duplicate announcements. Record what was actually observed.

## Notes for the AI

This is a planning handoff. The development marker is reversible and can be removed at 42o without changing game paths. Do not start a second demo instance or introduce a new dependency, standalone navigation shell or production flag. Do not open the real environment file. Keep implementation, review and integration on the local live workflow.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":12776,"specSha256":"475c5d7a64ea1413bfb36e35f6d10b2d91d297c3a141ed593b29c93b774fe653","branch":"refs/heads/feature/live-page-and-scoreboard","head":"e9054683f16d8f6721a2f2f5224cb19b09569439","baseRef":"refs/heads/live","baseCommit":"e9054683f16d8f6721a2f2f5224cb19b09569439","sourceTree":"0341b42428ec47ca185dae4c0aff39a83b490f0c","absentOptional":[]} -->
