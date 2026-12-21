# Fix: Recognizable club names

**Type:** Fix
**Status:** verified
**Branch:** fix/recognizable-club-names

## The problem

Impeccable F5. Codes are hard to identify without crests.

## The fix

Show short names on Home and Games cards and game headings. Keep names readable without crests, with code and TBD fallbacks.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run game-matchup-header.spec.js games-layout.spec.js home-layout.spec.js game-overview.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":646,"specSha256":"03d5d45f5cc087aaf31e1b1b14baefe9d2ba23bdf25b9772e19c2f1930b31e7a","branch":"refs/heads/fix/recognizable-club-names","head":"e0dacfc77b8eb723452894a566e75fd8061e3e9f","baseRef":"refs/heads/master","baseCommit":"e0dacfc77b8eb723452894a566e75fd8061e3e9f","sourceTree":"b4028d0987bb3ed4cc7d59b8a51cec97d4ee6d87","absentOptional":[]} -->
