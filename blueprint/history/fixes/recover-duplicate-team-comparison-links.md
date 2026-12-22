# Fix: Recover duplicate team comparison links

**Type:** Fix

**Status:** verified

**Branch:** `fix/recover-duplicate-team-comparison-links`

## The problem

Impeccable Round 2 F19. An edited link can show the same team twice.

## Build steps

- [x] Keep Team A and ask for a different opponent when a valid club is repeated. Done when replacing either pick cannot resurrect the duplicate.

## Verify

Open an OLY duplicate, check available opponents, replace the second club and change the first pick.

## Evidence

Four checks passed with the existing explicit teams view retained. Changing either picker clears the duplicate and stale game.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js -g "duplicate team|Compare offers|custom pickers|linked game".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":814,"specSha256":"36196fe2c48e51a363a471996ef427dfc908fb72fa45b45e687941ecc89ba6f8","branch":"refs/heads/fix/recover-duplicate-team-comparison-links","head":"56ce88ab2417ef9e6e329ae132727e6ce3f00e3a","baseRef":"refs/heads/master","baseCommit":"56ce88ab2417ef9e6e329ae132727e6ce3f00e3a","sourceTree":"7a68a6234c5f587cf9d06435831e8a2e0a02dd11","absentOptional":[]} -->
