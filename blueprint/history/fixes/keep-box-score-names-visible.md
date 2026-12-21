# Fix: Keep box score names visible

**Type:** Fix
**Status:** verified
**Branch:** fix/keep-box-score-names-visible

## The problem

Impeccable F6. Horizontal scrolling replaces the name with a photo or jersey number.

## The fix

Keep the name and jersey pinned through the last stat on both box score views. Retain desktop portraits and readable row labels.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run game-box-score.spec.js game-advanced-box-score.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":651,"specSha256":"9d745b88dd782d561f2ebeb2716de1cb24b409ab23b168618dad36d7ab9302b7","branch":"refs/heads/fix/keep-box-score-names-visible","head":"be206dbfea0df0d35a158f6913a1e6316f6ffce7","baseRef":"refs/heads/master","baseCommit":"be206dbfea0df0d35a158f6913a1e6316f6ffce7","sourceTree":"9ef7355c4fb4ca01c7c621d8876198c7f8e934c0","absentOptional":[]} -->
