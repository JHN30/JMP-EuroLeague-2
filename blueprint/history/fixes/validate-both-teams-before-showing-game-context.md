# Fix: Validate both teams before showing game context

**Type:** Fix

**Status:** verified

**Branch:** `fix/validate-both-teams-before-showing-game-context`

## The problem

Impeccable Round 2 F18. An edited comparison link can attach an unrelated game to the selected pair.

## Build steps

- [x] Use the resolved matchup for the header, back action and meeting marker. Done when reversed valid pairs work and mismatches do not show a game.

## Verify

Check a mismatched and reversed pair for game 406, then the game return path and phase changes.

## Evidence

Four checks passed including an edited mismatch, both orders of the correct pair, linked return after reload and meeting context.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js -g "linked game|phase change keeps|Final Four tallies|venue records".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":871,"specSha256":"3143d4ed67c3f565645bf94d98d04ef0254490949ddc72bae6fdbcfffe8411ab","branch":"refs/heads/fix/validate-both-teams-before-showing-game-context","head":"3e4688164a9f245aab25bf7e3df5d51625f9c9d5","baseRef":"refs/heads/master","baseCommit":"3e4688164a9f245aab25bf7e3df5d51625f9c9d5","sourceTree":"5ce2485afad3eb1ba687d206c5d2e2a16f374bb4","absentOptional":[]} -->
