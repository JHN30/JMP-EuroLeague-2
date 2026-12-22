# Fix: Increase inactive tab contrast

**Type:** Fix

**Status:** verified

**Branch:** `fix/increase-inactive-tab-contrast`

## The problem

Impeccable Round 2 F22. Inactive shared tabs are too faint over light backgrounds.

## Build steps

- [x] Strengthen enabled inactive labels with the theme foreground while keeping hover and the selected underline. Done when both palettes reach 4.5 to 1.

## Verify

Measure inactive text and active underline at 320px and desktop with each palette. Check representative responsive pages.

## Evidence

Five checks passed. Inactive tabs meet 4.5 to 1 in both palettes at 320px and 1280px while the 2px active underline remains visible.

Passed npm run build and Playwright with local data. Browser command arguments included tab-contrast.spec.js responsive.spec.js -g "inactive tabs|Standings does|Compare does|Game detail does|Leaders does|Team detail does|Player detail does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":921,"specSha256":"a18838ffa172e62fcde5616e42c11f214cb1bc50bf5ce73ef0cc8d79a6c3b83a","branch":"refs/heads/fix/increase-inactive-tab-contrast","head":"6ec31ffa10b0dbe975c1c64d98880f31c001fdd5","baseRef":"refs/heads/master","baseCommit":"6ec31ffa10b0dbe975c1c64d98880f31c001fdd5","sourceTree":"088035b61208207fdaa93580e835a97888b92f19","absentOptional":[]} -->
