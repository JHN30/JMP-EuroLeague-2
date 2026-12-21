# Fix: Mobile Home score and standings shortcuts

**Type:** Fix
**Status:** verified
**Branch:** fix/mobile-home-score-and-standings-shortcuts

## The problem

Impeccable F2. Recent results follow a long schedule and league table on phones.

## The fix

Keep upcoming games first. Add two mobile links in the round header that jump to the existing panels with room for the sticky navigation.

## Build steps

- [x] Add links and browser coverage. Done when both targets are visible below the sticky bar at phone width, desktop stays unchanged and keyboard focus follows each jump.

## Verify

Confirm local API health. Run home-layout.spec.js home-round-status.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":737,"specSha256":"b5d60788cd375aaa7cd772ea573c2457bc140b2ae2d470de4c51a3143309e7ef","branch":"refs/heads/fix/mobile-home-score-and-standings-shortcuts","head":"ccbcb1bfc9c04da137e2d5a24ea2067857bae718","baseRef":"refs/heads/master","baseCommit":"ccbcb1bfc9c04da137e2d5a24ea2067857bae718","sourceTree":"5797c6c5e06567cfc3b957a2a7396052379cfd0d","absentOptional":[]} -->
