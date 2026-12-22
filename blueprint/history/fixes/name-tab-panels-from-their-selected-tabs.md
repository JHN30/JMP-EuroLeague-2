# Fix: Name tab panels from their selected tabs

**Type:** Fix

**Status:** verified

**Branch:** `fix/name-tab-panels-from-their-selected-tabs`

## The problem

Impeccable Round 2 F17. Repeated keys produce duplicate IDs and focused panels are unnamed. This also addresses ledger F-18.

## Build steps

- [x] Give each strip unique tab IDs, label panels before focus and expose the nested box score panel. Done when labels follow selection including shared controls.

## Verify

Check keyboard focus on the game panel, nested view, team phase and profile sections and check unique IDs.

## Evidence

Five checks passed. A keyboard test exposed nested focus moving on mount, resolved by focusing only on an actual key change. Ledger F-18 remains fixed pending audit.

Passed npm run build and Playwright with local data. Browser command arguments included game-box-score.spec.js profile-tabs.spec.js -g "panels|profile remembers|phone box".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":941,"specSha256":"523cbc4faadfd2f816b4620ce5af61e38316f70b59cf356d59de3237e2f97603","branch":"refs/heads/fix/name-tab-panels-from-their-selected-tabs","head":"d97e6e193c2f2cccc2c19c44ab28b1eaa15a5904","baseRef":"refs/heads/master","baseCommit":"d97e6e193c2f2cccc2c19c44ab28b1eaa15a5904","sourceTree":"d85e777a3755b1ed168958830873dac21ae76e19","absentOptional":[]} -->
