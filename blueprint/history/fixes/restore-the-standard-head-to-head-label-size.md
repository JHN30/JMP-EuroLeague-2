# Fix: Restore the standard head to head label size

**Type:** Fix

**Status:** verified

**Branch:** `fix/restore-the-standard-head-to-head-label-size`

## The problem

Impeccable Round 2 F24. The team comparison label shrinks to 9.6px on phones.

## Build steps

- [x] Use the established eyebrow label size at every width. Done when the text is 12px at 320px and both team links remain readable.

## Verify

Check the header at 320px and desktop, team links, group places and the Final Four alternative.

## Evidence

Four checks passed including 12px text and no overlap with team links at 320px and 1280px, plus grouped standings and Final Four context.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js responsive.spec.js -g "team comparison names|header tracks|Compare .*two teams|Head-to-head does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":863,"specSha256":"287d65a081066d77f00762b4166398d8c9f12b6c007e3e1c01c3416125395cf8","branch":"refs/heads/fix/restore-the-standard-head-to-head-label-size","head":"c7dc33028584c1bd1246612c58eac684b8561400","baseRef":"refs/heads/master","baseCommit":"c7dc33028584c1bd1246612c58eac684b8561400","sourceTree":"26eb8634876cfb34c742211ccbae48a1867c15db","absentOptional":[]} -->
