# Feature: Box score and Team comparison

**From build-plan:** feature 42h
**Build attempt:** 1
**Status:** verified
**Branch:** feature/box-score-and-team-comparison
**Integration branch:** live

## Goal
Traditional and advanced views, team and player totals, changes, foul trouble and comparisons. Distinguish incomplete or delayed figures from zero.

## Design reference
Use the sibling live demo's game views with this site's panels, navigation, responsive breakpoints and theme tokens.

## In scope
Traditional and advanced views, team and player totals, changes, foul trouble and comparisons. Distinguish incomplete or delayed figures from zero.

## Out of scope
Production cutover, other plan leaves, changes to the live collection window and demo deployment.

## Build loop
Continuous through 42k. One review packet per feature and no checkpoint commits. Integrate locally into live.

## Build steps
- [x] 1. Add the box score and dashboard link. Done when teams, traditional and advanced totals, sorting, highlights and foul trouble are accessible.
- [x] 2. Connect team comparison. Done when incomplete or delayed sources remain distinguishable from real zeroes and the Overview opens comparisons.

## Files / areas
Native game components in frontend/src/live, Game Detail integration and frontend/e2e/live-native.spec.js.

## Data / contracts
Use normalized box scores, play and shot details and per-source freshness. Keep the same game URL and tab keys as published reports. Keep one game subscription. Use existing normalized data and render missing or delayed information honestly.

## Testing
Run the root build, offline live client checks, focused lint and local-only Playwright scenarios for the steps. Check navigation, keyboard access and mobile layout. Run responsive coverage at completion.

## Notes for the AI
Preserve historical game reports, the external production handoff and the separate master branch. No remote effects.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1950,"specSha256":"85a4205242fd63ffa985625c5f59b25762db2bc700afb4d1de8bbdc7d9b586b3","branch":"refs/heads/feature/box-score-and-team-comparison","head":"7bae6bb75bad4c95bd121ebdf013c50a84a3fe79","baseRef":"refs/heads/live","baseCommit":"7bae6bb75bad4c95bd121ebdf013c50a84a3fe79","sourceTree":"f6c50133491b7b6fb1d2c7da6d5339ff02cfa849","absentOptional":[]} -->
