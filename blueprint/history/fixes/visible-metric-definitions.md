# Fix: Visible metric definitions

**Type:** Fix
**Status:** verified
**Branch:** fix/visible-metric-definitions

## The problem

Impeccable F17. Fans have no visual indication that a metric has a definition.

## The fix

Use a dotted underline on existing HeaderTip triggers without changing layout or behavior. Verify touch, focus and hover on game statistics.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run game-box-score.spec.js game-team-comparison.spec.js grouped-standings.spec.js player-statistics-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":709,"specSha256":"9e4bce60a1aa1a6008195f52b1227dc5498cd44b433bb8ee9b347a461aadf0e1","branch":"refs/heads/fix/visible-metric-definitions","head":"759c3800c50a3d0ce450e502b2504d00a712b884","baseRef":"refs/heads/master","baseCommit":"759c3800c50a3d0ce450e502b2504d00a712b884","sourceTree":"1876322ca30b679fa5ee082b932e92b67cb785fb","absentOptional":[]} -->
