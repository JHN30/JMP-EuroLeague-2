# Fix: Games live first

**Type:** Fix
**Status:** verified
**Branch:** fix/games-live-first

## The problem

The Games schedule buries active scores in pregame cards. Live and official results look different and tablet widths can hide both leading scorers.

## The fix

Use the agreed C featured pair and B scoreboard for remaining live games, results and upcoming fixtures. Rank confirmed live games by overtime, Q4 within five points, other Q4, Q3, Q2, Q1. Within each group use smallest margin then tip-off and game code. Re-evaluate at initial confirmation, live membership changes and period changes, never on ordinary score ticks. Retain known stale scores as Last outside Live. Preserve visible-only Header demand, official result precedence, season/group/round navigation, game links and return focus. No fake period splits, extra feeds or dependency on demo files.

## Build steps

- [x] Integrate live priority and score display. Done when six simultaneous games produce two stable features and four compact rows, with no winner treatment on ties or provisional leads.
- [x] Apply responsive scoreboards, filters, round navigation and partial-load handling. Done when results retain scorer identity, upcoming games show local time and form, and failed lookups do not silently change rounds or groups.
- [x] Verify with local Playwright and inspect both themes. Done when live updates, keyboard, touch, archived competitions, failures and representative phone, tablet and desktop captures are checked.
- [x] Refine the Games header and round selector. Highlight changed live totals without moving cards. Keep initial scores and reduced-motion mode still. Verify keyboard, touch and desktop layouts.
- [x] Return to the inline desktop title and right-aligned selector, remove the last-five caption, and keep hover styling off the option list and button backgrounds.

## Verify

Confirm local API before browser runs and use X-Disable-Live. Test simulated period changes, score corrections, stale and final transitions, date groups and native game links. Run focused browser specs including responsive, frontend lint and root build.

## Evidence

The local Chromium run covered 65 scenarios. It passed 62 initially. The three failures involved a stopped feed before tip-off, a test date that had already passed, and a selector that matched group labels on links. After fixes, all 25 affected and adjacent checks passed, including all three failures. Six simultaneous games and changing scores were simulated with the live provider disabled. Screenshots covered 320 to 1440 px, including both themes on mobile. The touch check verified that a score shortcut focuses the corresponding link and that status filters show the expected games.

Frontend lint, the root build and git diff --check passed. No live game-night feed was exercised. Cards use the total, period and clock available from the score summary.

The initial header refinement passed 25 focused Playwright scenarios, frontend lint, the production build and git diff --check. Inspected 320 to 1536 px, including group navigation and both themes. At 390 px the next arrow stayed in place when the shortcut disappeared. Keyboard focus survived a round change and repeated hover interruptions settled without moving the target. Motion review returned ship for the sampled round-arrow and simulated score changes. The 380 ms score tint fired only for the changed number, with no cue on load, clock ticks or reduced motion.

After review, restored the inline title and right-aligned desktop controls, kept the full-width phone picker and removed the last-five caption. The round picker uses the app's shared select. Arrow hover now changes only the icon color and keeps the icon centered. All 21 focused Chromium scenarios passed, including the new hover regression check. Inspected both arrows and the open list in dark and light themes, checked widths from 320 to 1440 px, and verified frontend lint and the production build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3992,"specSha256":"03aa0bfbd99efbbbefd148f1803cb0805232b02f2351038e550a6abff5ea4f7a","branch":"refs/heads/fix/games-live-first","head":"225008629c70befef6f688d19346aca260db69a5","baseRef":"refs/heads/live","baseCommit":"225008629c70befef6f688d19346aca260db69a5","sourceTree":"de8e75a1c73985251053a4ece1b382094efc6196","absentOptional":[]} -->
