# Fix: Give the Home standings a single heading

**Type:** Fix

**Status:** verified

**Branch:** `fix/give-the-home-standings-a-single-heading`

## The problem

Impeccable Round 2 F27. Home repeats Standings above the table title.

## Build steps

- [x] Remove the repeated kicker and keep League table or Group tables according to season format. Done when both formats retain their heading and the Standings shortcut still focuses the table.

## Verify

Check the Home shortcut, single and grouped seasons, form and position change, plus narrow Home layout.

## Evidence

Six checks passed for grouped and single-table headings, recent form, position changes, keyboard shortcut focus and phone layout.

Passed npm run build and Playwright with local data. Browser command arguments included home-layout.spec.js home-form-chart.spec.js grouped-pages.spec.js responsive.spec.js -g "Home shortcuts|League table|Home shows the Top 16|single-table wording|Home does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":965,"specSha256":"d2d9d3150f778aeca8dbe1130e3169ac9210e8465b6d55c765d37df6daf384b1","branch":"refs/heads/fix/give-the-home-standings-a-single-heading","head":"e8468f603cece9da7953b2fd68bc856694abfa3e","baseRef":"refs/heads/master","baseCommit":"e8468f603cece9da7953b2fd68bc856694abfa3e","sourceTree":"0c6fd2dc76f371f685f1f7e0f5a5f41773891da7","absentOptional":[]} -->
