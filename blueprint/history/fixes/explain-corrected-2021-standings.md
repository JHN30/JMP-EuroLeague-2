# Fix: Explain corrected 2021 standings

**Type:** Fix

**Status:** verified

**Branch:** `fix/explain-corrected-2021-standings`

## The problem

Impeccable Round 2 F8. Direct Standings visits omit the exclusions shown on Home.

## Build steps

- [x] Show a short regular season note beside the table. Done when it names the three excluded clubs and the final 28 counted games without affecting other seasons.

## Verify

Check direct loads, archive navigation and the retained game and team exceptions.

## Evidence

Five browser checks passed, including direct 2021 and 2022 visits, season navigation and the 320px table.

Passed npm run build and Playwright with local data. Browser command arguments included excluded-season.spec.js season-status.spec.js responsive.spec.js -g "corrected standings|data caveat|Standings does".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":831,"specSha256":"c63a7ddcddb24deafd0e88d87066f1e4378e629aae67315b99345deef72a73d4","branch":"refs/heads/fix/explain-corrected-2021-standings","head":"6562722e1642c07f1976297fb5985e2083d8e21f","baseRef":"refs/heads/master","baseCommit":"6562722e1642c07f1976297fb5985e2083d8e21f","sourceTree":"2a83bc7ab1af434e851e4c35ab147a478b003601","absentOptional":[]} -->
