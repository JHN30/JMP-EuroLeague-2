# Fix: Give latest scores a single Home heading

**Type:** Fix

**Status:** verified

**Branch:** `fix/give-latest-scores-a-single-home-heading`

## The problem

Impeccable Round 2 F28. Results repeats the meaning of Latest scores on Home.

## Build steps

- [x] Remove the Results kicker while preserving the Latest scores heading and anchor. Done when shortcuts still focus live content and both Home panels have one title each.

## Verify

Check the keyboard jump on a phone, score cards and scorers, and Home layout in both themes.

## Evidence

Five checks passed including both keyboard shortcuts, exact headers, player information on scores, featured games and narrow layout.

Passed npm run build and Playwright with local data. Browser command arguments included home-layout.spec.js home-form-chart.spec.js responsive.spec.js -g "Home shortcuts|Latest scores|Home game and highlight|Home does|Game of the round is".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":925,"specSha256":"91f81e518e8de68f9c24e34dfdfb27c65921ab7c808062803da4a30cc3a44efb","branch":"refs/heads/fix/give-latest-scores-a-single-home-heading","head":"2dcc00dbed6f143958491d6c32fb43555e20be64","baseRef":"refs/heads/master","baseCommit":"2dcc00dbed6f143958491d6c32fb43555e20be64","sourceTree":"608afcf9614026e6e487ce9f0ecc84b566e4c190","absentOptional":[]} -->
