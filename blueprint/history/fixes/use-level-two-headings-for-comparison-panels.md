# Fix: Use level two headings for comparison panels

**Type:** Fix

**Status:** verified

**Branch:** `fix/use-level-two-headings-for-comparison-panels`

## The problem

Impeccable Round 2 F23. Main comparison panels skip directly from the page heading to level three.

## Build steps

- [x] Use level two for peer panels on both team and player comparisons, retaining level three for nested groups. Done when heading navigation follows the visual hierarchy.

## Verify

Check team and player Overview headings, player Statistics groups, team section changes and mobile comparisons.

## Evidence

Six focused checks passed for team and player panels, Statistics and both 320px layouts. Frontend lint passed and all 48 checks passed in the final combined run of compare.spec.js game-box-score.spec.js profile-tabs.spec.js phase-links.spec.js players-layout.spec.js tab-contrast.spec.js detail-back-links.spec.js.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js responsive.spec.js -g "two players open|team comparison names|Compare offers|venue records|Compare .*two".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1124,"specSha256":"182d3591f1f51d40c1592d29f4ed68e335c4fd9bb02031b98d9621e8fce05a0e","branch":"refs/heads/fix/use-level-two-headings-for-comparison-panels","head":"117a64c44ca7db579280b92013590db2e84a7913","baseRef":"refs/heads/master","baseCommit":"117a64c44ca7db579280b92013590db2e84a7913","sourceTree":"3bee6b64c6a9731bbfd1eebc20e6a74c6a07c198","absentOptional":[]} -->
