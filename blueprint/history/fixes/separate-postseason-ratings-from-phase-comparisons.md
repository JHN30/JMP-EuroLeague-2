# Fix: Separate postseason ratings from phase comparisons

**Type:** Fix

**Status:** verified

**Branch:** `fix/separate-postseason-ratings-from-phase-comparisons`

## The problem

[Round 2 F1](../../.impeccable/plan-2.md#f1). Team Compare joins Play-In, Playoffs and Final Four totals to full postseason ratings by club. Both Overview and Statistics count those ratings in the selected phase and rank them among that phase's clubs. In 2025 game 406, Olympiacos has a +12.5 differential over two Final Four games and a +19.8 margin over five postseason games.

## The fix

Keep the existing API and phase mapping. Count only comparable measures from the selected phase. In Statistics, present wider postseason ratings separately with game counts for both clubs and ranks among all postseason clubs with values. Keep same-scope comparisons, Leaders and missing values intact. Loading and retry behavior for partial comparisons belongs to F5.

## Build steps

- [x] Separate the two sets of rows for team comparisons. Done when Overview and the Statistics summary exclude postseason-only measures for all three knockout phases and regular season and Top 16 retain their matching ratings.
- [x] Label the separate Statistics section and add focused Playwright coverage. Done when the two samples and ranking populations are visible and changing phase restores the corresponding comparison.

## Verify

- Check local API health before browser tests. Open the team comparison from `/2025/games/406` on phone and desktop in both themes.
- Confirm the Final Four has four teams. Verify +12.5 in the phase and +19.8 in the postseason, with five games for OLY, six for MAD and ten postseason teams. Check both tallies against only eligible phase rows.
- Check Play-In, Playoffs, regular season and historical Top 16. Run focused comparison and responsive specs, frontend lint and the root build.

## Evidence

- Local Chromium checks for 2025 game 406 showed 9 Overview measures and a 13 to 10 Statistics tally. The differential ranked first of four, the postseason margin first of ten. Both themes fit at 320, 390 and 1440 pixels.
- Play-In and Playoffs each used 9 measures. Regular season and 2005 Top 16 each kept 16.
- All 48 tests passed in `compare.spec.js`, `compare-team-layout.spec.js`, `compare-layout.spec.js`, `leaders.spec.js` and `responsive.spec.js`. Both affected statistics tests passed again after the final label adjustment. Frontend lint and the root build passed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2478,"specSha256":"84ac870ad01b49b4a23bcee8dd443ba1365e64bbc0d3773cdc5bf7ca3d765864","branch":"refs/heads/fix/separate-postseason-ratings-from-phase-comparisons","head":"f0801f43f25f7328ec5a8b5e6c2603b7ecab4713","baseRef":"refs/heads/master","baseCommit":"f0801f43f25f7328ec5a8b5e6c2603b7ecab4713","sourceTree":"6cc5b8ebe5e944922ceef301289264624166318b","absentOptional":[]} -->
