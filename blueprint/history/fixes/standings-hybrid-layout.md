# Fix: Standings hybrid layout

**Type:** Fix
**Status:** verified
**Branch:** fix/standings-hybrid-layout

## The problem

Standings separates traditional columns from qualification context. Breakdowns, replay and metric comparisons are hard to follow across selections and smaller screens.

## The fix

Apply the user-approved preview D to the existing Standings route. Preserve season navigation, historical group and qualification rules, season notices, real data, team and game links, loading and failure handling. Keep the work frontend-only and independent of local demo files.

## Build steps

- [x] Integrate D's table, four splits, three breakdowns and contextual side panels. Done when the conventional columns remain accessible, narrow screens retain team identity and expandable rows show records and linked games.
- [x] Integrate D's Race controls and replay. Done when fans can follow one club, compare two or see all teams, with phase-correct rounds and independent historical groups.
- [x] Integrate D's Advanced tables. Done when metric headings toggle order, median bars follow the metric and grouped columns, ranks, ratings plot, scopes, rounds and explanations work.
- [x] Verify responsive, keyboard and historical behavior with targeted tests and a frontend build. Done when changed behavior has coverage and verification results are recorded.
- [x] Address screenshot feedback on column alignment, mode navigation, filter spacing, phone layouts and collapsed selection. Verify with rendered Playwright captures and regression checks.
- [x] Batch 1 · Table and mobile usability. Done when the rank, focus, scrolling and club action checks below pass on desktop and touch layouts.
- [x] Batch 2 · Race and Advanced. Done when the round, comparison, sorting and metric checks below pass for current and historical seasons.
- [x] Batch 3 · Final polish. Done when fallback, recovery, heading and copy checks pass and fresh verification evidence covers all three batches.

## Refinement handoff

Continue in this working tree after approval. The five checked steps above are the existing design D. Keep the uncommitted changes, including new files in `frontend/src/standings/` and `frontend/e2e/standings-layout.spec.js`. Leave demos and unrelated files alone. Use the existing frontend, API contracts and Playwright setup.

The December 25 Impeccable critique and audit found that ranks, rounds and selection can disagree across views. On phones, scrolling can hide context and keyboard actions. F1–F24 below refer to those two reports. Start with the four P1 issues in Batch 1. Keep the dense desktop table, three modes, shareable URLs, group boundaries, historical rules and season notices intact.

### Batch 1 · Table and mobile usability

Start in `StandingsTable.jsx`, `StandingsParts.jsx`, `ClubDetail.jsx`, `AdvancedTable.jsx`, `standingsData.js` and `standings.css`.

| Finding | Acceptance check |
| --- | --- |
| F1 · P1 | Home, Away and Last 10 cards use the active table's split rank even when sorted by scoring margin. For the 2026 R19 snapshot, Fenerbahçe (11–0) is #1 at home and Olympiacos #2. Keep Overall rank separately labeled. Identify official ranks on breakdown cards or omit ambiguous numbers. Keep the “3 or fewer” definition visible on mobile Close wins cards. |
| F2 · P1 | Activate Paris (#11) from the play-in cutoff with Enter at 390 px. The expanded row's toggle receives visible focus. Tab reaches the team and game links before the footer. Apply this to all summary buttons that open rows. |
| F15 · P1 | Tab and Shift+Tab through Advanced headings at 390 px. After scroll snapping settles, the entire focused control, including Pace and Free throw rate, sits between the pinned cells and the right edge. |
| F16 · P1 | Swipe to the last column, then switch splits, breakdowns or Advanced column sets. Start each new set at the leading columns, including Wins for Results. Expanding and collapsing a club preserves the offset without a stuck touch highlight. |
| F3, F9 | Show movement on phones wherever the caption promises it. Keep Table and Advanced headings visible below the app bar and aligned with pinned and scrolling columns down to the last club. |
| F6, F7 | For tied cutoff records such as #10 and #11 at 10–9, identify official order and disclose unavailable tie-break details. Only name a verified deciding factor. Make it clear before selection that breakdowns use Overall and replace the split. |
| F8 | Keep crest links to team pages, including grouped seasons. Give them distinct accessible names and separated touch targets from the adjacent club button that expands details in Table or follows the club in Race. |
| F14 | Label the scoring basis near PF/PA and expanded per-game values. Reuse the season's regulation rule and identify averages that include overtime. |

### Batch 2 · Race and Advanced

Start in `RaceView.jsx`, `StandingsPage.jsx`, `AdvancedTable.jsx`, `AdvancedStandingsView.jsx` and `AdvancedExplainedView.jsx`.

| Finding | Acceptance check |
| --- | --- |
| F5, F17 | Distinguish scheduled rounds from available replay. At 2026 R19 show 19 of 38 and replay through 19. Never play future rounds. For 2012 Top 16 Group E, the last control, axis tick and accessible label all read round 14. Keep season-wide IDs for URLs, data and corrections. |
| F11, F13 | In comparison mode, name both clubs in the accessible chart description and provide their positions in an accessible round-by-round table or text equivalent. None shows only the followed club. All teams identifies the gray field as context and makes the followed club clear. Keep direct round selection and group isolation. |
| F4, F10 | Sort by column heading only. Reversing Net rating can put #20 first without renumbering tied ranks. State current order separately from which values rank best. Explain the median tick and show its value by the caption above the first row on phones. |
| F18, F20 | Sort by Defensive rating, then open Explained and keep that metric. In Ratings, collapsing details clears the expanded styling and state. Distinguish any retained plot marker from an open row, even when the plot is offscreen. |
| F21 | Use metric direction or neutral signed bars for relative defense. A favorable negative value must not read as a loss in either theme. |

### Batch 3 · Final polish

| Finding | Acceptance check |
| --- | --- |
| F12 | Block crest requests on a phone. Show the club code once, with a recognizable team link and accessible name even when the image fails. |
| F19 | Simulate a results 503 with successful official standings. Keep official rows usable, mark dependent figures unavailable and offer inline retry. Retry restores figures without losing the current selection. Never substitute zeros or another season's data. Retain full error recovery when the primary source fails. |
| F22 | Race has a descriptive level-two heading between the page title and level-three club names, appropriate for solo and comparison modes. |
| F23, F24 | Check phone wrapping in Advanced. Use concise text such as “Point differential per 100 possessions.” and “Select again to reverse.” Avoid orphaned final words at 390 px without clipping or forcing a single line. |

## Verify

- Before each browser run, confirm `http://localhost:3000/api/health` reports `"target":"local"`. Keep Playwright's `X-Disable-Live: 1` header. Use the existing local test setup. Treat snapshot values above as regression examples, never hard-code them in the UI.
- Add focused regression checks per batch to the existing Standings specs. Cover 2026 ongoing, 2025 completed (38 rounds) and `/2012/standings?phase=TS` Group E. Preserve cancelled and excluded seasons, corrections, qualification bands, knockout links and independent group selection.
- **Capture and visually inspect Playwright images after each batch.** Cover 320 px, 390 × 844, tablet and 1440 px desktop, both themes and reduced motion. Include a real touch gesture in emulation, a tap after a swipe, keyboard focus after scrolling settles, lower rows, reversed sorting, Race comparison, Explained and failure/retry states. Check alignment, padding, sticky overlap, clipping and stale selection. Record the images inspected and any limitations.
- After all batches, rerun the focused Playwright command below from `frontend`, frontend `npm run lint` and root `npm run build`. Record fresh results separately before restoring verified status.

## Verification results · design D baseline only

These checks predate the three refinement batches.

- Root `npm run build` passed for both apps. Frontend `npm run lint` passed.
- All 81 local Chromium checks passed using `npx playwright test standings-layout.spec.js standings-race-layout.spec.js grouped-standings.spec.js phase-links.spec.js grouped-direct-final-four.spec.js grouped-thirty-two.spec.js grouped-three-groups.spec.js grouped-four-groups.spec.js historical-era-pages.spec.js competition-context.spec.js cancelled-season.spec.js excluded-season.spec.js tab-contrast.spec.js responsive.spec.js smoke.spec.js --workers=3` from frontend.
- Checked 2026 table details and breakdowns from 320 to 1920 px, Advanced sort directions, Race follow and comparison, both themes and reduced motion. Simulating an unavailable Advanced round confirmed recovery to the latest round. Phone checks used browser emulation.

- After screenshot review, checked 260 combinations of viewport and page state from 320 to 1920 px. Inspected Playwright images in both themes, including sticky columns at the end of a touch swipe with club details open and closed. Added five regression tests for alignment, phone labels, selection and spacing.

## Verification results · refinement batches

Run on 2026-12-25 against the local database, after all three batches.

- Root `npm run build` passed for both apps. Frontend `npm run lint` passed.
- Focused Playwright command (the 15 specs listed above, `--workers=6`, 95 tests): 94 passed. The other, `grouped-thirty-two.spec.js` "2001: clubs of the forfeit…", hit its 30 s limit waiting for the Compare page. It passed in the previous full run and in 4 of 4 repeats afterwards. This work does not touch the Compare page.
- The previous full run found a real defect, now fixed: the table's resize observer could report after the table was removed. It also found one locator that used the crest link's old accessible name. That name changed for F8, so `competition-context.spec.js` was updated.
- Added 14 regression tests to `standings-layout.spec.js`: 6 for Batch 1, 4 for Batch 2 and 4 for Batch 3. They cover 2026, 2025 and 2012 Top 16 Group E.

Playwright images inspected, in both themes:

- **Batch 1:** Overall and Winning margins at 390 px, Home at 390, 834 and 1440 px, and Last 10 at 320 px. Lower rows with the pinned heading at 320, 390, 834 and 1440 px. Table and Four factors after a real touch drag. Paris opened from the cutoff with Enter. Pace focused by Tab. 2012 Top 16.
- **Batch 2:** Race comparison at 320, 390 and 1440 px, All teams at 834 and 1440 px, None at 320 and 390 px. 2012 Group E ending at round 14. Net rating reversed. Relative defense in both themes. Ratings after opening and closing a club.
- **Batch 3:** Blocked crests in Table, Race and Advanced. Results 503 in Overall, Home and Winning margins, and Home after Retry. Advanced captions at 320 and 390 px. Reduced motion on Home and Race.

Limitations: touch checks use Chromium emulation, so iOS Safari and a physical phone were not tested. Emulation spends the first tap after a fling on stopping it, on a plain page as well, so the drags pause before release.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":11682,"specSha256":"5fffd19838248e14a39c121a0d978ddf6edbe0f3f10148fcead3b34470617dcf","branch":"refs/heads/fix/standings-hybrid-layout","head":"5f3e67f1eed8b6bd140e2499b37ea1760b087cce","baseRef":"refs/heads/live","baseCommit":"5f3e67f1eed8b6bd140e2499b37ea1760b087cce","sourceTree":"edfff628225d5e8af7889cb395537d024354dee9","absentOptional":[]} -->
