# Feature: Play-by-play and Game flow

**From build-plan:** feature 42i
**Build attempt:** 1
**Status:** verified
**Branch:** feature/play-by-play-and-game-flow
**Integration branch:** live

## Goal
Live event updates, key moments, filters, search, lead changes, scoring runs and overtime. Keep corrected plays and their periods consistent across views.

## Design reference
Use the sibling live demo's game views with this site's panels, navigation, responsive breakpoints and theme tokens.

## In scope
Live event updates, key moments, filters, search, lead changes, scoring runs and overtime. Keep corrected plays and their periods consistent across views.

## Out of scope
Production cutover, other plan leaves, changes to the live collection window and demo deployment.

## Build loop
Continuous through 42k. One review packet per feature and no checkpoint commits. Integrate locally into live.

## Build steps
- [x] 1. Integrate a live feed with key moments and combined filters. Done when search, order and incoming or corrected plays work without resubscribing.
- [x] 2. Add the flow chart and summaries. Done when scoring runs, ties, lead changes and overtime follow the same corrected events.

## Files / areas
Native game components in frontend/src/live, Game Detail integration and frontend/e2e/live-native.spec.js.

## Data / contracts
Render normalized ordered plays and the shared current score. Group by reported period, including each overtime, and keep filters within the mounted game. Keep one game subscription. Use existing normalized data and render missing or delayed information honestly.

## Testing
Run the root build, offline live client checks, focused lint and local-only Playwright scenarios for the steps. Check navigation, keyboard access and mobile layout. Run responsive coverage at completion.

## Notes for the AI
Preserve historical game reports, the external production handoff and the separate master branch. No remote effects.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1967,"specSha256":"ddbcefd1ba873fc3fbf6960c7c2a293416272bbbef4ee53a90a62a76715932d1","branch":"refs/heads/feature/play-by-play-and-game-flow","head":"b715bc82b1c8bdae726c653ed2aa7bf999ceca0e","baseRef":"refs/heads/live","baseCommit":"b715bc82b1c8bdae726c653ed2aa7bf999ceca0e","sourceTree":"6252a781553cf3468ebce76d3b6ebb2a7282424c","absentOptional":[]} -->
