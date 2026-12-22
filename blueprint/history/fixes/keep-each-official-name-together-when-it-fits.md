# Fix: Keep each official name together when it fits

**Type:** Fix

**Status:** verified

**Branch:** `fix/keep-each-official-name-together-when-it-fits`

## The problem

Impeccable Round 2 F26. A line break can leave an official surname on its own.

## Build steps

- [x] Prefer breaks between people, keep commas attached and allow a name wider than the column to wrap. Done when missing officials still omit the row and the order stays intact.

## Verify

Exercise played, upcoming and missing officials across tabs. Measure each name at phone, tablet and desktop widths.

## Evidence

Seven checks passed. Measured names at 320px, 390px, 640px and 1280px, verified order and punctuation on both tabs and confirmed missing officials omit the row.

Passed npm run build and Playwright with local data. Browser command arguments included game-overview.spec.js responsive.spec.js -g "officials|arena|Game detail does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":920,"specSha256":"394738fcaceae496fdc1932b9af220e67aa968deb76ca4257ba65ea9ae1b3c9d","branch":"refs/heads/fix/keep-each-official-name-together-when-it-fits","head":"91e298fe3b9c39d6e00fea28f5cf429161a3e147","baseRef":"refs/heads/master","baseCommit":"91e298fe3b9c39d6e00fea28f5cf429161a3e147","sourceTree":"386e0a92e0b508c6207de072ff27e1f6749218f9","absentOptional":[]} -->
