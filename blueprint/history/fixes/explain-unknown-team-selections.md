# Fix: Explain unknown team selections

**Type:** Fix

**Status:** verified

**Branch:** `fix/explain-unknown-team-selections`

## The problem

Impeccable Round 2 F20. An unrecognized club in a shared address silently disappears.

## Build steps

- [x] Identify the invalid club and its picker while preserving the other choice. Done when either slot can be repaired without losing the valid team.

## Verify

Check both invalid slots, choose replacements and verify the duplicate team path stays separate.

## Evidence

Five checks passed, including replacing either unknown slot at 320px while retaining the other club, and duplicate recovery.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js responsive.spec.js -g "unknown team|duplicate team|custom pickers|Compare does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":832,"specSha256":"2b05010b28e1fd17c69828513f293b80af64c912c6fc21fd96954a987a0df480","branch":"refs/heads/fix/explain-unknown-team-selections","head":"2a7027d51d03a0aeb0d1d70b3e85f42d1213d378","baseRef":"refs/heads/master","baseCommit":"2a7027d51d03a0aeb0d1d70b3e85f42d1213d378","sourceTree":"d9d12e1dc1fecca54cbe22796df3a2300164b0f4","absentOptional":[]} -->
