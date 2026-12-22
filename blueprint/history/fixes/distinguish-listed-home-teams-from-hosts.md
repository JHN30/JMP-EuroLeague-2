# Fix: Distinguish listed home teams from hosts

**Type:** Fix

**Status:** verified

**Branch:** `fix/distinguish-listed-home-teams-from-hosts`

## The problem

Impeccable Round 2 F7. A listed home side need not play at its own arena.

## Build steps

- [x] Label the listed home side and remove venue advice and highlighting. Done when both team records have equal weight and game links still work.

## Verify

Check game 406 and a regular season game in Compare.

## Evidence

Three checks passed including game 406 and the regular season comparison. Both records remain available without venue advice.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js responsive.spec.js -g "venue records|Final Four tallies|Compare .*teams".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":785,"specSha256":"841c8be7028f3902d062ea5d268f0386176ae3a3daf4f305135a136d443af82f","branch":"refs/heads/fix/distinguish-listed-home-teams-from-hosts","head":"912dcd45d38eeb6c6076dc0c07819951091b10a0","baseRef":"refs/heads/master","baseCommit":"912dcd45d38eeb6c6076dc0c07819951091b10a0","sourceTree":"5e8aad1a8fb08e7d1764ebd012c186819ad78a23","absentOptional":[]} -->
