# Fix: Higher contrast comparison values

**Type:** Fix
**Status:** verified
**Branch:** fix/higher-contrast-comparison-values

## The problem

Impeccable F23. Orange values on orange-tinted comparison fills measure below 4.5 to 1 in light mode.

## The fix

Increase foreground contrast on highlighted comparison values without changing which team has the edge or altering unrelated orange accents. Verify both themes and the bar and chip variants.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run game-team-comparison.spec.js game-overview.spec.js team-overview-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":765,"specSha256":"858d5578e2923a55c56dba25b48550c73009bff6d597e4bdb77d44daca02782a","branch":"refs/heads/fix/higher-contrast-comparison-values","head":"cc198c9c7b06c161feaa02145565e0ea0683f2ef","baseRef":"refs/heads/master","baseCommit":"cc198c9c7b06c161feaa02145565e0ea0683f2ef","sourceTree":"37f7fbf78382e2eec5bbb07b776eb5e3a735c501","absentOptional":[]} -->
