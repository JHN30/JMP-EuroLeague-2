# Fix: Persist team and player profile tabs

**Type:** Fix

**Status:** verified

**Branch:** `fix/persist-team-and-player-profile-tabs`

## The problem

Impeccable Round 2 F11. Sharing an Advanced profile loses the tab and selected scope.

## Build steps

- [x] Read and update tab and scope with the live search parameters. Done when reload and history retain the selected tab, scope and phase on both profiles.

## Verify

Open both profiles, change Advanced scope, reload, change tabs and go back.

## Evidence

Both profile browser tests passed with phase retained through Advanced scope selection, reload, Overview and Back.

Passed npm run build and Playwright with local data. Browser command arguments included profile-tabs.spec.js player-advanced-layout.spec.js team-advanced-layout.spec.js -g "profile remembers|scope".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":831,"specSha256":"708e0d0a22f4e67e7fd893d1763b0f42b0658ea94c5875ea64eaeabcff972732","branch":"refs/heads/fix/persist-team-and-player-profile-tabs","head":"1300397d77296ec2897fe023bcdfbc6db4a8e20c","baseRef":"refs/heads/master","baseCommit":"1300397d77296ec2897fe023bcdfbc6db4a8e20c","sourceTree":"2dd0f7c3021b07e58300cfb480a86a07216dc6e4","absentOptional":[]} -->
