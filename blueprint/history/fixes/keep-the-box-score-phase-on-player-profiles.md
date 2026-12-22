# Fix: Keep the box score phase on player profiles

**Type:** Fix

**Status:** verified

**Branch:** `fix/keep-the-box-score-phase-on-player-profiles`

## The problem

Impeccable Round 2 F4. Opening a player from a knockout box score showed regular season averages without a phase label.

## Build steps

- [x] Pass the phase for box score links and keep Overview totals, form and best game within it. Done when Overview allows changing the phase even for an empty sample and the URL, games and points agree after reload.

## Verify

Follow Vezenkov from game 406 to Final Four, reload, switch to Regular Season and verify both samples. Exercise player and game layouts.

## Evidence

40 tests passed. Vezenkov showed 14.0 points across 2 Final Four games and 19.4 across 34 regular season games. Verified empty Play-In recovery, phase changes and layouts in both themes at phone and desktop widths.

Passed npm run build and Playwright with local data. Specs: game-box-score.spec.js game-advanced-box-score.spec.js player-overview-layout.spec.js player-statistics-layout.spec.js responsive.spec.js.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1100,"specSha256":"68b7e11286d1c2af7dcac2aa3fed6417e206384d6fa513efb71ab1da55764d17","branch":"refs/heads/fix/keep-the-box-score-phase-on-player-profiles","head":"05c4f6cd048a35bfee87d68ec78539690b0b4eeb","baseRef":"refs/heads/master","baseCommit":"05c4f6cd048a35bfee87d68ec78539690b0b4eeb","sourceTree":"da890feb7f7873098dc296999efa1ce186ce5e34","absentOptional":[]} -->
