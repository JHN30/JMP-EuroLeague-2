# Fix: Make matchup definitions accessible

**Type:** Fix

**Status:** verified

**Branch:** `fix/make-matchup-definitions-accessible`

## The problem

Impeccable Round 2 F12. The comparison overview relies on hover titles for matchup metrics.

## Build steps

- [x] Use the Statistics tooltip component for each defined matchup edge. Done when tapping or focusing a metric exposes its definition.

## Verify

Check keyboard focus, dismissal and phone taps on the team comparison overview.

## Evidence

The touch and focus test initially exposed an empty tooltip. After using the same definition fallback as Statistics, both browser checks passed.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js -g "matchup definitions|Final Four tallies".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":799,"specSha256":"6c746767317f139e035694d8b9505cc5d4ed0dc4767eed653c386a54a22d6505","branch":"refs/heads/fix/make-matchup-definitions-accessible","head":"482e9a56c37b0169acbd695850c1490d80a3c12e","baseRef":"refs/heads/master","baseCommit":"482e9a56c37b0169acbd695850c1490d80a3c12e","sourceTree":"b3e84103f82605a349c5aa23fe1979dde43699c7","absentOptional":[]} -->
