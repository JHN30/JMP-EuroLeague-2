# Fix: Lead phone box scores with basic totals

**Type:** Fix

**Status:** verified

**Branch:** `fix/lead-phone-box-scores-with-basic-totals`

## The problem

Impeccable Round 2 F13. The traditional phone table separates rebounds and assists from points.

## Build steps

- [x] Use one phone column order for the header, player rows, team rows and totals. Done when MIN PTS REB AST lead on phones and names stay pinned.

## Verify

Check the 320px table through the last column, desktop totals and Advanced view.

## Evidence

All six checks passed after accounting for hidden header definitions and the fixture total. AST fits completely at 320px and player names stay pinned.

Passed npm run build and Playwright with local data. Browser command arguments included game-box-score.spec.js responsive.spec.js -g "game-box-score|Game detail does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":848,"specSha256":"cbf4b7f097883c9657d511698fed9faad36c9249da1e3bff31c1d2af0f42c37b","branch":"refs/heads/fix/lead-phone-box-scores-with-basic-totals","head":"3050912c163cd6ebbf6b49f6c19ed7beb9b7d46f","baseRef":"refs/heads/master","baseCommit":"3050912c163cd6ebbf6b49f6c19ed7beb9b7d46f","sourceTree":"c52a2973bd30905408a5396447f200bc0c945b2e","absentOptional":[]} -->
