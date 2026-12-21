# Fix: Remove the finished season schedule panel

**Type:** Fix
**Status:** verified
**Branch:** fix/remove-the-finished-season-schedule-panel

## The problem

Impeccable F15. Home repeats the completion notice in an empty Upcoming games panel.

## The fix

Hide the Home panel and its spacing only for a confirmed completed season with a successful empty schedule. Keep the header, cancellation, pending stage, unavailable data, retry and Live behavior.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run home-round-status.spec.js season-status.spec.js historical-era-pages.spec.js home-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":787,"specSha256":"d5ccbf9a4e9e6f50f21e7744fd9e4338196f92603f8868b2ec5eaf63a1260ff6","branch":"refs/heads/fix/remove-the-finished-season-schedule-panel","head":"69350ff90d73b6f77feb6db87fd943099d266317","baseRef":"refs/heads/master","baseCommit":"69350ff90d73b6f77feb6db87fd943099d266317","sourceTree":"cc41e00880e28ea9dd0705b71e38ef0ff3002b29","absentOptional":[]} -->
