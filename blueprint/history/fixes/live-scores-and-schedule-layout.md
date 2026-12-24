# Fix: Live scores and schedule layout

**Type:** Fix
**Status:** verified
**Branch:** fix/live-scores-and-schedule-layout
**Integration branch:** live

## Problem
A due game can sit below upcoming fixtures and never request its score until scrolled into view. Regrouping disrupts reading. Quiet days bury the next tip and repeat metadata. Status, crest, loading and enlarged-text fallbacks need work.

## Approved solution
Implement the Live audit and critique recommendations. Keep visible-only subscriptions, local dates, confirmed game states, fixture links and detail behavior.

## Steps
- [x] Prioritize active and unresolved games, preserve reading position and make status and freshness clear.
- [x] Center a single scoreboard, condense schedules and results, prioritize next tip on quiet days, and improve loading, retry, empty states and schedule fetching.
- [x] Polish crest fallbacks, enlarged text, keyboard access and skip link. Add regression coverage and verify.
- [x] Fold unconfirmed games into the schedule, show just the tip or last score, and use the same transparent crest treatment for every club.

## Done when
A due game is visible and requested on mobile without scrolling. Updates preserve orientation. Off days show the next game first. Status, local time, score and club names remain readable across sizes. Verify with local Live and responsive Playwright specs, visual checks, targeted lint and build.

## Verification

- Local API target confirmed. 131 Playwright checks passed with live-native.spec.js, live.spec.js, live-fixtures.spec.js and responsive.spec.js (4 workers). Added regression tests for phone entry, Tab order, scroll stability, enlarged text, crest failure, and retry after a concurrent batch fails.
- Chromium with local Round 20 fixtures and simulated scores requested game 193 immediately at 390x844. Checked both themes, widths from 320 through 1440, 200% text, and Next tip navigation back to the correct game. Live collection disabled.
- npm run build, targeted ESLint on edited JavaScript and JSX, and git diff --check passed. No blocking findings or pending review. No merge or commit.
- After simplifying the schedule, 98 live-native and responsive checks passed. Build, lint and diff checks passed. Inspected the mobile list with simulated scores and verified all 30 crest images loaded with transparent backgrounds on the quiet-day page.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2397,"specSha256":"3e03665be6d16d22fd779d56fad1dc9d1a5772afc496fe1109e8591ee9c88277","branch":"refs/heads/fix/live-scores-and-schedule-layout","head":"7db3c47b80210b0cdf3628b1c956e2d2c824a069","baseRef":"refs/heads/live","baseCommit":"7db3c47b80210b0cdf3628b1c956e2d2c824a069","sourceTree":"b3fcf973de4e11535c0bc2654d18ee9d4f4cdba4","absentOptional":[]} -->
