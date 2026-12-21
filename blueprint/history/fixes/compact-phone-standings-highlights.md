# Fix: Compact phone standings highlights

**Type:** Fix
**Status:** verified
**Branch:** fix/compact-phone-standings-highlights

## The problem

Impeccable F11. Five highlights push the first ranked row below the phone viewport.

## The fix

Show a compact qualification cutoff and an accessible Highlights toggle on phones. Keep the desktop strip and group-specific cutoffs and omit missing cutoffs.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run grouped-standings.spec.js cancelled-season.spec.js standings-race-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":718,"specSha256":"3928ed5c7965444aa39c152173e8775343bf765500e5a15576d509622a50a1d0","branch":"refs/heads/fix/compact-phone-standings-highlights","head":"88bbba503360a8b818848226110d964a17c62293","baseRef":"refs/heads/master","baseCommit":"88bbba503360a8b818848226110d964a17c62293","sourceTree":"0f3ac379dc849ed7bd5e704517f927ca29449455","absentOptional":[]} -->
