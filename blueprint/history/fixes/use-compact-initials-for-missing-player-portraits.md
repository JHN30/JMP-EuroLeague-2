# Fix: Use compact initials for missing player portraits

**Type:** Fix

**Status:** verified

**Branch:** `fix/use-compact-initials-for-missing-player-portraits`

## The problem

Impeccable Round 2 F14. A missing or failed photo leaves a large empty silhouette above the name.

## Build steps

- [x] Render a compact initials fallback in the profile hero when the portrait is missing or fails. Done when successful portraits retain their size and other portrait uses retain their silhouette.

## Verify

Test failed, missing and successful player photos, mobile and desktop dimensions, and narrow page behavior.

## Evidence

Ten checks passed including successful, missing and failed images, names, and responsive layouts. Verified compact initials in both themes at phone and desktop widths.

Passed npm run build and Playwright with local data. Browser command arguments included player-overview-layout.spec.js players-layout.spec.js responsive.spec.js -g "profile portrait|hero shows|missing club|Player .*does|Players does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1031,"specSha256":"1a2cb9366ce47186cebb4ff376fd82fedd2d7249cdda984158318e3967371785","branch":"refs/heads/fix/use-compact-initials-for-missing-player-portraits","head":"3f58bb57805bc6019a3be0b87b76d317d86a96ce","baseRef":"refs/heads/master","baseCommit":"3f58bb57805bc6019a3be0b87b76d317d86a96ce","sourceTree":"3b2b9400fbd78db533fc12d042530bdc8863e52d","absentOptional":[]} -->
