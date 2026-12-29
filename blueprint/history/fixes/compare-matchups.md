# Fix: Compare matchups

**Type:** Fix
**Status:** verified
**Branch:** fix/compare-matchups

## The problem

The Compare picker separates a live score from its clubs and leaves the tipoff visible above it. A quick player search can select an older result. Date labels, control alignment and the extra title panel make the round harder to scan on a phone.

## The fix

Apply the approved B landing page to Teams and Players. Keep the existing navbar, season data, live subscription rules, navigation, direct links and completed-season suggestions. Apply the approved A/B hybrid to the selected comparison’s Overview for teams and players. Apply the approved D hybrid to Statistics for both comparisons. Apply the approved B/C hybrid to Rosters. Apply the approved C/A hybrid to team and player Trends with B’s game log as a second view.

## Build steps

- [x] Simplify the title and type switch, align both pickers and fix stale, duplicate and failed player selections. Done when keyboard and touch users can reliably select a valid pair or recover from a failed search.
- [x] Feature live games with club identities and their score or unavailable state together, retain independent game and compare actions, and group the remaining fixtures by local day. Use the same layout for qualified player matchups and retain league leader pairs. Done when all games remain reachable, changing scores stay with the right clubs and scheduled, finished and historical rounds work without simulated data in the app.
- [x] Lead with side-by-side per-game values and league ranks, offer biggest rank gaps, and place an interactive percentile profile alongside. Done when both types of comparison give a quick read on desktop and phone, keep phase context, and distinguish missing or unqualified data from zero.
- [x] Refine recent form, leaders and shared games. Done when fans can switch between five and ten results, open the relevant game or player comparison, and read the same stat columns for both players. Preserve game links, live context and season highs.
- [x] On desktop, stack Meetings under Team leaders when Last 10 is selected. Done when Last 5 restores full-width Meetings, the leader selection survives both changes, and phones keep the same reading order.
- [x] Smooth the change between Last 5 and Last 10. Done when Meetings moves both ways, quick changes keep the final selection, related controls give brief feedback and reduced motion avoids travel.

- [x] Implement Statistics D for both comparisons. Done when highest and lowest league ranks open the matching rows, fans can switch between mirrored ranks and an exact difference table, and categories, modes, phase-specific data, unavailable ranks and postseason scope remain clear on phones and desktops.
- [x] Balance the Statistics columns around whole categories. Done when both layouts finish level on desktop without splitting a category or adding blank space on phones.

- [x] Combine position matchups and rotation depth on team Rosters. Done when fans can pick two players, compare them in the selected phase, explore ranked rotations and position shares, and sort complete per-game and impact rosters on desktop and mobile. Distinguish registrations, appearances and postseason coverage, including unavailable data.

- [x] Compare recent form with the selected phase on both Trends pages. Done when each metric opens an interactive chart, game-by-game results link to games, the phase breakdowns show sample sizes, and signed values, sparse logs, keyboard use and mobile layouts are verified.

## Verify

Check the Compare, live fixture and responsive Playwright specs against the local database. Inspect screenshots in both themes on desktop and phone, including enlarged text, missing scores and simultaneous live games. Run frontend lint and the root build. Make the requested local checkpoint on the fix branch after verification of the picker. For Overview, repeat these checks, including keyboard and touch, historical phases, and missing ranks.

## Landing page verification

- 91 Chromium tests passed across the four Compare specs, live fixtures and responsive checks against the local database.
- Inspected both themes, 320–1920px layouts, doubled text on narrow phones, and simulated missing scores, simultaneous games and three-digit scores. Six visible live games used a single score request.
- Frontend lint and the root build passed. Game data for the live scenarios was mocked only in Playwright.

## Overview verification

- The final combined Chromium run passed all 93 tests across Compare, Compare team and player layouts, Compare landing layouts, live fixtures and responsive checks. The local API reported the local database.
- Inspected team and player comparisons in both themes, including a simulated live fixture, enlarged text at 320px, keyboard and touch interaction, and widths through 1920px. Verified one and two unqualified players, plus the Final Four fallback to phase-specific statistics.
- The frontend lint, root build and whitespace checks passed. Statistics, Rosters and Trends remain separate design reviews.
- After the Last 10 layout adjustment, 60 Compare and responsive tests passed, along with frontend lint and the root build. Inspected desktop and mobile screenshots, including one-season and two-season meeting histories.
- After the motion pass, all 61 Compare and responsive Chromium tests passed against the local database. Frontend lint, the production build and whitespace checks passed. Checked both directions with quick taps, keyboard input, reduced motion and the fallback without View Transitions.
- The motion review returned **ship** for the Meetings transition and the results reveal. Playwright captured both directions at desktop and phone widths with normal and reduced motion after the Impeccable recorder failed to settle.

## Statistics verification

- All 97 Chromium tests passed across the four Compare specs, live fixtures and responsive checks using the local database. Frontend lint, the root production build and whitespace checks passed.
- Inspected team and player screenshots in both themes and layouts, including widths from 320 to 1920px and doubled text at 320px. Tested keyboard and touch activation, reduced motion, separate postseason ranks, two unqualified players, zero shot attempts and accumulated totals.
- Adjusted club shares to always use per-game data and clarified offensive and defensive rebound descriptions. Rosters and Trends remain separate reviews.
- After balancing category placement, all 63 Compare detail and responsive tests passed, along with frontend lint, the production build and whitespace checks. Both layouts ended level for teams and players at 1070, 1280, 1500 and 1920px. Inspected desktop and phone screenshots and checked 320px with doubled text.

## Rosters verification

- The B/C hybrid combines position picks, an expandable rotation ranking and sortable per-game and impact rosters. Rotation depth starts at five pairs. Position and scoring shares use estimates from per-game figures. Players with multiple clubs are marked.
- All 99 Chromium tests passed across Compare, live fixtures and responsive specs on the local database. After adjusting the small-screen summary, all 59 tests in compare-team-layout, compare and responsive passed again. Frontend lint, the root build and whitespace checks passed.
- Inspected screenshots in both themes from 320 to 1920px, including doubled text at 320px. Confirmed the 2024 playoff link retains its phase, the empty Play-In has no invented continuity and Retry restores returning minutes after a simulated history failure.
- At 320px with doubled text the shared navbar back arrow overlaps the season. The navbar is unchanged and outside this tab’s scope. Trends remains for separate review.

## Trends verification

- Team and player Trends use compact recent averages with phase comparisons, expandable shared-scale charts and a linked game log. Both sides align by recency. Common opponents use average margin per meeting to keep repeat fixtures comparable. Player splits show appearance counts on phones.
- Checked team and player screenshots in light and dark themes, tested widths from 320px to 1920px and doubled text at 320px. Confirmed negative PIR, keyboard and touch controls, sparse phases, rolling averages and full-phase game links. The previously recorded shared navbar overlap at 320px with doubled text remains outside this change.
- Frontend lint, root production build and whitespace checks passed. The four Compare specs, live fixtures and responsive checks ran on local data. 100 of 101 passed together. Home (2021 data caveat) timed out waiting for loading to finish. All 24 responsive tests passed on rerun without code changes.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":8795,"specSha256":"5ca2cdeb455566f48eb02755945a9702329ce53c7bf680e7f15f870efe15af89","branch":"refs/heads/fix/compare-matchups","head":"36b8753faa040658f8888c4135809bd44b443b16","baseRef":"refs/heads/live","baseCommit":"4d159cf5f07a24e23246b14f0f05b3f7712e555d","sourceTree":"926e47b7ae2478afbc6fd33a4ca692b68d554b7d","absentOptional":[]} -->
