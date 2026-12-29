# Fix: Postseason race and bracket

**Type:** Fix
**Status:** verified
**Branch:** fix/postseason-race-and-bracket

## The problem

The race only shows games near a cutoff, hiding other live games. Expanded games and standings leave empty columns. Selecting a matchup can lose context and incomplete series look live between games.

## The fix

Apply approved B during the regular season and A for the playoffs and completed seasons. Use existing live subscriptions, official results and season formats. Keep navigation, historical rules, cancellation and data-quality warnings intact.

## Build steps

- [x] Bring the featured game and race above the projection. Done when any live round game can feature with both clubs, score and clock, the two lists expand independently, each game appears once and desktop columns finish together.
- [x] Streamline the connected bracket, stage navigation and deciding result. Done when keyboard and touch users can inspect matchups and return, confirmed scores stay distinct from series wins and historical seasons retain their recorded outcomes.
- [x] Verify the page. Done when targeted browser tests, production build, responsive screenshots and local live simulations pass.

## Verify

Check the 2026 race, playoff simulation, 2025 final and historical formats on desktop and mobile. Verify collapsed and expanded states, game links, Back, keyboard, reduced motion, light and dark themes and enlarged text.

## Verification results

- Passed `npm run build` and scoped frontend lint with `npx eslint src/postseason e2e/postseason*.spec.js e2e/live-fixtures.spec.js`.
- All 92 Playwright checks passed against the local database in one run with three workers. Specs were postseason, postseason-layout, postseason-clinch, live-fixtures, responsive, grouped-postseason, historical-direct-eight, elimination-series and cancelled-season.
- Inspected Chromium screenshots in both themes and checked widths from 320 to 1920 pixels, including 320 pixels with doubled text. The featured game appears once and both desktop columns align in all four expansion combinations. Keyboard Escape restored focus on mobile.
- Simulated a game outside the cutoff zones, five simultaneous games and an active playoff series with a score correction. The live score stayed separate from the series tally. No real upstream feed was used for these checks.
- Modern seasons and completed direct-eight seasons use the new bracket. Older group and elimination formats retain their dedicated layouts.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2514,"specSha256":"f97b5d227a4aa0d07e88329ee55450b2ba2d285ad027d7fe77f380cbcba5ccb5","branch":"refs/heads/fix/postseason-race-and-bracket","head":"61fe6cc9600a8d43934fb2622b729833c1120570","baseRef":"refs/heads/live","baseCommit":"61fe6cc9600a8d43934fb2622b729833c1120570","sourceTree":"1d2124a784a83d3c5748f6c997879cec785382f3","absentOptional":[]} -->
