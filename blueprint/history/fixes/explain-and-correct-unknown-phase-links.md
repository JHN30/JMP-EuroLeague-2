# Fix: Explain and correct unknown phase links

**Type:** Fix

**Status:** verified

**Branch:** `fix/explain-and-correct-unknown-phase-links`

## The problem

Impeccable Round 2 F21. An unsupported phase silently shows a different stage while leaving the bad code in the address.

## Build steps

- [x] Once stages load, replace an invalid phase with the displayed stage and explain it on that history entry. Done when valid and absent phases stay unchanged and other choices survive.

## Verify

Check Compare with a tab and both clubs, Standings, a canonical team address and a later phase selection.

## Evidence

Nine checks passed. The fallback explanation stays with the corrected history entry, and a new tab opening the corrected URL sees no warning. Verified Compare, canonical profiles, Standings, Games and Leaders.

Passed npm run build and Playwright with local data. Browser command arguments included phase-links.spec.js compare.spec.js readable-addresses.spec.js responsive.spec.js -g "phase-links|phase change keeps|unknown code|Standings does|Compare does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1077,"specSha256":"ce1799705f4254aeaa433dff42c3db69e70777e8c59a005cfa85942d3be4597e","branch":"refs/heads/fix/explain-and-correct-unknown-phase-links","head":"7208720b2f1fcc252c68314b6dc5076b260d7782","baseRef":"refs/heads/master","baseCommit":"7208720b2f1fcc252c68314b6dc5076b260d7782","sourceTree":"7f993afba9c9af9f8051922475005718e03bf18b","absentOptional":[]} -->
