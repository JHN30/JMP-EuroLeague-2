# Fix: Shareable analysis tabs

**Type:** Fix
**Status:** verified
**Branch:** fix/shareable-analysis-tabs

## The problem

Impeccable F9. Game and Compare sections reset to Overview after reload or sharing.

## The fix

Store the top-level tab key in tab, validate against available tabs, and replace the URL while preserving other query values and navigation state. Default to Overview on unknown or unavailable tabs.

## Build steps

- [x] Connect both tab strips to the address. Verify reload, direct links, return to the same game tab, invalid values and clean picker links.

## Verify

Confirm local API health. Run compare.spec.js compare-layout.spec.js compare-player-layout.spec.js compare-team-layout.spec.js game-overview.spec.js game-box-score.spec.js game-flow-layout.spec.js game-team-comparison.spec.js game-shooting.spec.js game-rotations.spec.js game-play-by-play-layout.spec.js urls-and-titles.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":969,"specSha256":"c1e2f7a2220158403220db0b069ba84d72f93c00ca18df712917249fc977e22f","branch":"refs/heads/fix/shareable-analysis-tabs","head":"36efb54932d6555808ceb4fa0ca5f644f9b7e0cf","baseRef":"refs/heads/master","baseCommit":"36efb54932d6555808ceb4fa0ca5f644f9b7e0cf","sourceTree":"60b8a8b25911b2ae1d74d6a44fe04e49e34b847f","absentOptional":[]} -->
