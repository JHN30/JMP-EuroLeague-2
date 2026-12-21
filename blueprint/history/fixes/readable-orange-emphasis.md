# Fix: Readable orange emphasis

**Type:** Fix
**Status:** verified
**Branch:** fix/readable-orange-emphasis

## The problem

Impeccable F24. Small orange labels lose contrast on light panels and featured tints.

## The fix

Use the stronger comparison orange for light-mode text emphasis, retaining the existing fills and dark palette. Verify a minimum 4.5 to 1 ratio for the featured game, player award and winning scores in both themes.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run home-form-chart.spec.js home-layout.spec.js game-team-comparison.spec.js grouped-standings.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":755,"specSha256":"4fad1e09911377fa2d6606262580e29cc35446e03d68ef6068a275a11df24890","branch":"refs/heads/fix/readable-orange-emphasis","head":"9eee493144904415dd5ec00582221c68754eaaf7","baseRef":"refs/heads/master","baseCommit":"9eee493144904415dd5ec00582221c68754eaaf7","sourceTree":"67010a21531c65c03ec9761742d425a79210b2de","absentOptional":[]} -->
