# Fix: Clarify the top scorers note

**Type:** Fix

**Status:** verified

**Branch:** `fix/clarify-the-top-scorers-note`

## The problem

Impeccable Round 2 F25. The scoring note leaves the final word on its own line on phones.

## Build steps

- [x] Use the planned wording and prefer balanced last lines for comparison notes. Done when the note explains the ranking and the scorer comparison link still opens.

## Verify

Check the note and the Top scorers link on a narrow screen, including history and the adjacent team sections.

## Evidence

Three checks passed for the revised note, player comparison navigation and history on a 390px phone, and the 320px team layout.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js responsive.spec.js -g "Top scorers opens|team comparison names|Compare .*two teams".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":866,"specSha256":"b022b175da0802871a20744fafe49a8fc294fd1a68b5e86398d3f02f205ea671","branch":"refs/heads/fix/clarify-the-top-scorers-note","head":"09618f7bcdc7f854b42e84e45a87ca3a5d516dff","baseRef":"refs/heads/master","baseCommit":"09618f7bcdc7f854b42e84e45a87ca3a5d516dff","sourceTree":"09aa2e2ab17aabc1fc41109f7c47bd46cc65a375","absentOptional":[]} -->
