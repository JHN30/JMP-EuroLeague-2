# Fix: Game detail views

**Type:** Fix
**Status:** verified
**Branch:** fix/game-detail-views

## The problem

Fans see empty live tabs before tipoff and lose sight of the score while following the dashboard. Completed games should retain their existing report. The reviewed revision on 27 December is the visual reference.

## The fix

Apply the approved upcoming, live and finished layouts on game detail routes. Use existing schedule, standings, play and report data. Keep real game lifecycle, score retention, offline replay lab, archive handling, links and navigation. Exclude the demo switcher from production. Let developers inspect the states on a game URL without opening a live stream.

### Live detail tabs follow-up for Claude

Resume at the first unchecked step on `fix/game-detail-views`. The Dashboard pass below is complete. Preserve the existing worktree including untracked implementation files. This pass covers **Overview, Box score, Game flow, Rotations, Team comparison, Shooting and Play-by-play** for active games and their development replay. Only touch Dashboard where it shares the selector, scoring components or navigation. Keep its one-screen desktop layout, mobile stack, fullscreen, team shortcuts and scoring cues. Keep the site navbar, upcoming and published reports, backend, feed subscriptions and data calculations intact.

**Why change it.** The Dashboard's Game views popover becomes a separate horizontal tab strip below a large scoreboard. In `frontend/src/live/LiveAnalysis.jsx`, `open()` forces a page-top scroll on every switch when `back` exists. At 844×390 no tab content is visible initially. The recording also switches from Replay to Live in the detail header.

**Visual reference.** Open the local [current and proposed layouts](../../.impeccable/review/game-detail/live-views.html). It compares screenshots for all seven views, including a browser-only compact mockup. Its controls inside the screenshots are illustrative. If the ignored gallery is unavailable, use the layout below. Keep all information and interactions identified in the steps, including cumulative scores even though the mockup hides the duplicate quarter card.

| Viewport | First content now | Mockup | Proposed placement |
|---|---:|---:|---|
| 1366×768 | 567px | 272px | Compact matchup and clock on left, quarter table on right |
| 844×390 | 555px | 241px | Keep the two columns in landscape when they fit |
| 390×844 | 364px | 261px | Matchup followed by quarter table |
| 320×640 | 381px | 261px | Same stacked layout with compact team names |

Measurements are from the viewport top to `#live-content` on the normal Q2 replay at default text size. Use them as layout targets. Allow wrapping for warnings, extra periods, long names and enlarged text.

### Completed Dashboard follow-up

The checked Dashboard steps established the baseline. The stacked layout below superseded the earlier phone summary switch. Preserve that behavior during the detail tabs follow-up.

The phone reference is the four demo screenshots from 27 December at 23:13. The same layout is available in the sibling project `D:\jmp-project\jmp-euroleague-live-demo` under `frontend/src/components/DashboardTab.tsx`, `Scoreboard.tsx`, `KeyPlayers.tsx` and `KeyPlays.tsx`. Use it for visual reference only. Keep this app's Game views menu, team links, design tokens and existing live data logic. No new dependencies.

| Surface | Intended layout |
|---|---|
| Phone through 680px | Expanded scoreboard → Leaders and team totals → Key plays → Shooting → Score evolution. One scrolling page, one court at a time. |
| Tablet above 680px and below 64rem | Same reading order and compact pinned score. Keep two courts where they fit and provide direct Shooting access for both clubs. |
| Desktop from 64rem | Keep the three columns, mirrored courts, independent play feeds, Fit window and fullscreen. Preserve the one-screen layout. |

The finding IDs below refer to the 22:20 UTC [critique](../../.impeccable/critique/2026-12-27T22-20-31Z__frontend-src-live-dashboard-jsx.md) and [audit](../../.impeccable/audit/2026-12-27T22-20-31Z__frontend-src-live-dashboard-jsx.md). The steps are self-contained if those local reports are unavailable.

## Build steps

- [x] Give upcoming games a full-width matchup, Compare link and available season context. Retain completed report tabs and comparisons with a tighter header and responsive flow. Done when both are usable on desktop and mobile without pregame live panels.
- [x] Integrate the three-column dashboard, focus mode, shared court modes, phone summary switch and development preview. Done when a recorded and a simulated live game show usable detail tabs, partial feeds retain the confirmed score, and the player stats fit.
- [x] Exercise game lifecycle and viewport cases. Done when targeted browser checks and frontend lint and build have passed and the real routes have been visually checked.
- [x] Let the active live dashboard occupy a window on scroll, keep team and feed context and verify compact through large displays.
- [x] Move dashboard navigation into the live scoreboard, keeping all views reachable without changing the site navbar.
- [x] Simplify team headings and period labels, keep both shooting modes the same size and restore live scoring and play highlights from the reference replay.
- [x] **1. Restore mobile reading order and visible focus** (F1, F2, F5, F8, F9). In `frontend/src/live/Dashboard.jsx`, `LiveAnalysis.jsx` and `dashboard.css`, remove the exclusive mobile summary switch and its unused state. Render sections in reading order, with desktop placement handled by the grid. Let the expanded score scroll away. Show round, date, venue and the latest confirmed basket when available, independent of the active court or team. Reuse the `PinnedScore.jsx` pattern below the navbar once the expanded score leaves view. Show both team codes, score, period and clock in about 44–48px. Tapping it returns focus to the expanded score. Preserve replay and delayed-state clarity and avoid duplicate score announcements or a second bar when the existing fallback scoreboard is active. Account for both sticky heights when moving focus. **Done when** one downward scroll path reaches every section, a landscape phone can read plays, and Tab or Shift+Tab never lands behind either bar. Reproduce the previous failure by scrolling to the bottom at 390×844 and tabbing between Shooting, Box score and tied leaders.
- [x] **2. Make mobile team comparisons and recent plays usable** (F3, F4, F6, F10, F16). In `components/KeyPlayers.jsx` build one mobile Leaders comparison with team codes shown once, shared PTS, REB and AST rows, player names and values, tied-leader dialogs and seven team totals (FG%, 3P%, REB, AST, STL, BLK, TO). Keep a labeled Box score action. In `components/KeyPlays.jsx` use All and the two actual team codes, defaulting to All. Filter using club IDs before limiting the feed. Show the five most recent matching plays in normal phone page flow, with a labeled Play-by-play action. Keep desktop's separate feeds and the reader's position. Distinguish empty and missing data. Do not flash old plays when changing a filter. Keep real new-play highlights and leader updates. Use 12px or larger run tags and 44px coarse-pointer targets. **Done when** both C. Jones entries can be attributed to the right club, ties open and close by keyboard, and the less active team still has results when the newest 12 plays favor its opponent.
- [x] **3. Give the courts and lead chart sufficient space** (F7, F10, F11, F15). In `Dashboard.jsx`, `dashboard.css` and the dashboard uses of `components/ShootingPanel.jsx` and `components/Evolution.jsx`, put the phone team picker and Zones and Shots controls inside Shooting. Keep the made/missed key in the heading row and a labeled Shooting action for the selected club. Size the court from available width and its SVG aspect ratio. Remove phone height limits that shrink the court or chart. Keep the lead facts, legend, minute exploration and Game flow action readable. Keep one clearly labeled Both courts switch on desktop near the courts, visually separate from the lead chart. Ensure both tablet shortcuts work. **Done when** the court dimensions match in both modes, the selection survives opening Shooting and returning, the play filter is independent, and every chart and action fits at 320px without page-level horizontal scrolling.
- [x] **4. Enlarge crests and finish scoreboard details** (F6, F12, F13, F14, F17). Adjust the Dashboard's crest slots and code fallbacks together. Start around 56–64px on phones and 88–96px at 1902×853. Scale smoothly on shorter screens and check the old 740px height breakpoint. Reserve the image space during loading. Keep the score dominant, protect long names and leave room for +1/+2/+3 cues. Improve the light-theme away fallback to at least 4.5:1. Keep TOT, FLS and TOUT, with a keyboard and touch explanation of total points, period fouls, penalty and timeouts remaining out of the allowance. Explain waiting versus unavailable feeds using known state only. Keep confirmed scores and warnings visible in fullscreen. **Done when** crests or fallbacks, period totals including overtime, clock, status and run are legible in both themes without overlaps or desktop clipping.
- [x] **5. Verify and record evidence.** Update the existing phone assertions in `frontend/e2e/live-native.spec.js` to exercise the continuous layout. Scope team buttons to their control groups. Retain existing tests for desktop fit, scoring, warnings, focus mode and navigation. Run the checks below and record actual results separately from the baseline. **Done when** the targeted checks pass, screenshots have been inspected and any unavailable states are disclosed.

- [x] **1. Use the same navigation on all eight live views.** In `LiveAnalysis.jsx` make `GameViews` take the actual active key. Keep one Game views trigger in the scoreboard header, with the current view title visible alongside the score context. Retain all eight destinations, selected state, arrows, Enter, Escape, focus return and working fullscreen exit. Remove the redundant horizontal game tab strip on the active live path only. Preserve section-specific controls such as Traditional/Advanced and team selectors. Preserve URL parameters, deep links, return state and the single stream. **Done when** Dashboard → Overview → Box score → Dashboard and direct links work with mouse, keyboard and touch. No duplicate game selector, clipped menu or stale Dashboard selection.
- [x] **2. Build one compact scoreboard for the seven detail views.** Keep the existing live eligibility conditions apart from the active tab. Preserve the original `NativeGame.jsx` and `GameScoreboard.jsx` fallback paths for loading, held, delayed, saved and final states, including warnings, retries and publication controls. Reuse Dashboard's `Periods`, `PeriodTerms`, score synchronization rules, crest fallbacks and `ScoreGain` rather than deriving new totals. Scope compact styles separately from the full Dashboard grid. Place Games back where applicable, active title, Live or Replay, game status, round/date when space permits and Game views on one header row. Below, show both clubs, score, clock, Q1–Q4, overtime, TOT, FLS, TOUT and penalty indication. FLS is period team fouls. TOUT is remaining out of the allowance. Retain the help popover and show dashes for unconfirmed figures. If the period feed is absent, keep the confirmed score visible. **Done when** all seven headers agree with Dashboard on the same frame, a replay stays labeled Replay even when pinned, and regular Q2 content starts within roughly 290px on laptop and phones and 260px in landscape.
- [x] **3. Keep navigation reachable while reading.** Replace the unconditional `window.scrollTo` with explicit view transitions. Keep the header mounted between detail views. At the top, switching changes the content without moving the page. From deep in a view, keep the compact score and Game views accessible together and align the next section's start just below the visible bars. Do not preserve an unrelated deep scroll offset or jump through the large score. On Dashboard entry from a detail view return to the score. Dashboard shortcuts must land on the requested team and view even when activated far down the phone page. Reuse `PinnedScore.jsx` behavior where appropriate, preserving tap-to-score and avoiding nested buttons, duplicate announcements or a second pinned bar. Check offsets for Play-by-play's period headings and Latest action, the site navbar and keyboard focus. **Done when** the switcher stays findable after scrolling, selected content and focus are visible in both directions, and a new score or feed refresh never resets scroll.
- [x] **4. Consolidate Overview and check all seven panels.** In `components/OverviewTab.jsx`, avoid a second full quarter table when the header already shows it. Retain cumulative score after each period and the winning-quarter distinction in a compact breakdown, plus complete fallback rendering when the header lacks the table. Preserve game facts, starters, officials, foul and timeout context and Full comparison. Keep each other tab's existing data and actions. Address demonstrated mobile clipping, inaccessible controls or sticky overlaps locally. **Done when** the checks below pass at phone and desktop widths with no page-wide horizontal scroll, and users can reach the last box-score column and the last play.
- [x] **5. Verify and hand back evidence.** Update tests using direct horizontal tab locators in `frontend/e2e/live-native.spec.js` to use the existing `openTab` helper or the visible Game views menu on the active path. Keep fallback and finished-tab assertions. Add regression coverage for the first content position, scrolled switching, current menu selection, replay identity, period values, keyboard and touch, retaining selection on return and no additional stream. **Done when** the targeted tests, lint and production build pass, screenshots have been inspected, and actual results and any limitations are recorded separately below. Stop before commit or merge.

## Verify

### Live detail tabs

Use the local health check and commands in the Dashboard verification section below. Inspect 320×640, 390×844, 768×1024, 844×390 and 1366×768 in Chromium, including simulated touch. Check a wide desktop, both themes, text zoom, three-digit scores, overtime, late or missing data, playback, and transitions into a saved or published result. Keep a before/after screenshot of the three-view navigation sequence and the scrolled state. Test the existing recorded game if present, plus simulated live feeds for repeatable updates.

| View | Required check |
|---|---|
| Overview | Same score, period and clock as Dashboard. Cumulative scores remain available. Full comparison opens Team comparison. |
| Box score | Sort PTS, switch Traditional/Advanced and both teams, swipe the table to the final column with the player name visible. Preserve changes and foul warnings. |
| Game flow | Check lead tracker interaction, runs, period scores and incomplete play history. |
| Rotations | Tap a stint and a lineup. Verify the readout, matching spans and both clubs. |
| Team comparison | Check both club columns, longer labels, missing values and the lower sections. |
| Shooting | Switch team, Q2, Zones and Chart. Return to Dashboard and check the intended team and court mode. |
| Play-by-play | Combine period, scoring and team filters. Test ordering, Latest and new events while reading earlier plays, including sticky headings under the new header. |

Use local API health before Playwright. Check upcoming, live, saved, finished and mobile layouts, drill-down navigation, focus exit and preview isolation. No changes to collector or deployment.

### Dashboard verification and shared commands

- Before each Playwright run, confirm `http://localhost:3000/api/health` reports `target: local`. Use the current app at `http://localhost:5173/2026/games/66?view=live` with the local recording if present. The reference is `http://localhost:5174/?game=E2026-66` with its backend on 3001. Use the existing simulated feeds for repeatable tests. Keep recordings and developer controls out of production.
- From `frontend`, run `npx playwright test live-native.spec.js responsive.spec.js`, `npm run lint` and `npm run build`. Exercise real touch gestures in emulation, keyboard navigation, reduced motion, both themes, delayed and absent feeds, overtime, repeated baskets and corrections. Check that updates preserve filters and that switching views opens no extra stream.
- Inspect screenshots at 320×640 and 390×844 (expanded, scrolled, filtered, both court modes), 844×390 landscape, 768×1024 tablet, 1024×768, 1366×740, 1902×853, 2560×1440 and 3840×2160. Check around 680px and 64rem. Verify loaded crests and failed-image fallbacks separately. If external images are blocked, use an existing local image fixture to check slot sizing and disclose the limitation.
- Return a single review packet with the changed files, test results, screenshot locations and any unresolved issues. Stop before commit or merge.

## Evidence

### Live detail tabs review before implementation

On 28 December the existing seven views opened at all five review sizes with no document overflow. Twenty-five targeted live-native tests passed. The replay reproduced the scroll reset and incorrect Live label. Phone checks exercised comparison navigation, box-score sorting, team and mode switches, horizontal scrolling, stint and lineup details, shooting controls and combined play filters. In a 390×844 emulated touch retest, two of three attempts to tap Play-by-play after swiping the Box score table horizontally left the view on Box score. The tab strip moved to reveal Play-by-play. The separate navigation and filter check passed. Retest this sequence using the new menu. The gallery is a visual prototype only. These results do not verify the new steps.

### Live detail tabs after implementation

- Final run of `live-native.spec.js`, `responsive.spec.js` and `live-fixtures.spec.js`: 141 Chromium tests passed with four workers, API on the local database. Frontend lint and production build passed, with no local replay code in the build.
- Content now starts at 272px (1366×768), 252px (844×390 and 768×1024) and 273px (390×844 and 320×640) in all seven views on the Q2 replay. No document overflow at any of the five sizes.
- New tests cover one header with the Dashboard's figures and first content position, scrolled switching with a new score, replay identity once pinned, and a swiped box score followed by the menu on touch. Tests that used the old strip on the active path now use the menu. The stuck box score test reads quarter points from the header.
- Checked in the recorded game: sorting, Traditional/Advanced, both teams and the last box score column, lead tracker, stint and lineup taps, Q2 shot chart and return to the Dashboard with Shots kept, combined play filters, oldest first, sticky headings and leaving fullscreen through the menu. Tab and Shift+Tab never stopped behind the bar at 390×844, 844×390, 768×1024 and 1366×768.
- Inspected both themes, 1902×853, 1024×768, 681px, double overtime, three-digit scores, long names, failed crests and 130% text. Long names touched the score at 1024px and were fixed.
- Dashboard: the header and its Game views button are shared, and on phones and tablets the button now joins the pinned bar. Its view name is hidden on desktop and up to 370px, where it added a line.
- After a fast flick, Chromium touch emulation uses the next tap to stop the flick, on any button. This matches the earlier Play-by-play taps that failed. A second tap works, and so does the first tap after an ordinary drag. The test uses a drag.
- Limits: no physical phone, Safari or Firefox. "Before" captures are the gallery originals, which do not include a scrolled state. After captures are in `.impeccable/review/game-detail/after/` (ignored by git).

### Dashboard follow-up (steps 1 to 5)

- Final run of `live-native.spec.js` and `responsive.spec.js` passed 106 Chromium tests with the default four workers and the API on the local database. An earlier run with six workers had four page-load timeouts. Those four then passed twice each on their own. Frontend lint and production build passed, with no local replay controls in the build.
- Specs changed: the phone test now covers the continuous layout, the phone box score test uses the shared Box score action, and new tests cover the play filter, focus with tied leaders, and tablet fullscreen warnings.
- Focus: Tab and Shift+Tab never stopped behind the bars at 390×844, 844×390 and 768×1024.
- Courts keep the same size in Zones and Shots (340×327 at 390px, 278×267 at 320px). No sideways page scroll at 320px or 390px, and no Dashboard touch target under 44px at either width.
- Crests: 56px at 320, 60px at 390, 81px at 1366×740 and 94px at 1902×853. No overlap with +2 or +3 cues, three-digit scores, two overtimes or long names. The light-theme away fallback measures 5.6:1.
- Inspected screenshots at every listed size in the recorded game, plus waiting and delayed feeds. Checked taps, swipes, chart dragging and reduced motion in emulation.
- Limits: loaded crests used local image fixtures, so remote crest loading was not checked. No physical phone, Safari or Firefox was used.

### Baseline

The results below predate the five Dashboard follow-up steps.

- The live scoring and court updates passed 103 Chromium tests across live-native and responsive, frontend lint and production build. Checked the Partizan replay against the demo, including +1, +2, +3, overtime, reduced motion and reading older plays during updates. Measured matching Zones and Shots heights at six widths from 320 to 1902 pixels and checked dashboard fit through 4K.

- Frontend lint and production build passed. No local replay controls or sample recordings in the built app.
- 194 Chromium tests passed across live, game detail and responsive specs using the local API.
- Dashboard navigation passed 102 live-native and responsive tests, four focused dashboard reruns, changed-file lint and the production build. Verified the scoreboard menu in keyboard, emulated touch and fullscreen use.
- Live dashboard refinement passed 136 tests across live-native, live-fixtures, live and responsive, plus a final rerun of the three dashboard cases. Frontend lint and production build passed again.
- Verified window fit at 1902 × 853, 2560 × 1440, 3440 × 1440 and 3840 × 2160, including overtime. Checked all three phone summaries and simulated touch navigation in Chromium.
- Checked the dashboard from 320 to 1890 pixels wide, including the 1890 × 844 reference, fullscreen, overtime and tied leaders. Live checks used a recorded game and simulated feeds.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":23034,"specSha256":"9c3e7934e1454384e6c07f592f65e02da065acc9185fe6ec6aa25e55c9a9915d","branch":"refs/heads/fix/game-detail-views","head":"73cd4297f962db7a1c9d6b33402e06ff671d42f4","baseRef":"refs/heads/live","baseCommit":"73cd4297f962db7a1c9d6b33402e06ff671d42f4","sourceTree":"8e65237c576d1be30fa9a9056e1634e4cc9661ec","absentOptional":[]} -->
