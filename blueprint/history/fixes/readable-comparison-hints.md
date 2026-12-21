# Fix: Readable comparison hints

**Type:** Fix
**Status:** verified
**Branch:** fix/readable-comparison-hints

## The problem

Impeccable F22. Lower is better renders at 9.6px or 10.4px.

## The fix

Use sentence case and the 12px metadata scale for both comparison layouts. Keep hints associated with the metric and allow wrapping at narrow widths.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run game-team-comparison.spec.js game-overview.spec.js team-overview-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":666,"specSha256":"bb0c536a07f9edf888a94187ab7b9073a5517f72db5b2cb2c85fa38e27983d02","branch":"refs/heads/fix/readable-comparison-hints","head":"5372df2afaf8f6d466264273f6d0d4671e16d9df","baseRef":"refs/heads/master","baseCommit":"5372df2afaf8f6d466264273f6d0d4671e16d9df","sourceTree":"f7a836f4d18a85dab51f6677d310d6eece3be95c","absentOptional":[]} -->
