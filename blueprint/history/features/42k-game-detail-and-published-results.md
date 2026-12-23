# Feature: Game Detail and published results

**From build-plan:** feature 42k
**Build attempt:** 1
**Status:** verified
**Branch:** feature/game-detail-and-published-results
**Integration branch:** live

## Goal
Use the existing game path for preview, pregame, live, final and warehouse report. Preserve an available final across midnight, restarts and publication delays. Handle cached previews, missing snapshots and corrections. A game nobody watched must still open with the best available data.

## Design reference
Use the sibling live demo's game views with this site's panels, navigation, responsive breakpoints and theme tokens.

## In scope
Use the existing game path for preview, pregame, live, final and warehouse report. Preserve an available final across midnight, restarts and publication delays. Handle cached previews, missing snapshots and corrections. A game nobody watched must still open with the best available data.

## Out of scope
Production cutover, other plan leaves, changes to the live collection window and demo deployment.

## Build loop
Continuous through 42k. One review packet per feature and no checkpoint commits. Integrate locally into live.

## Build steps
- [x] 1. Recover retained finals on the game route. Done when reload, midnight, missing or expired snapshots and a game with no live audience use the best available data without restarting expired streams.
- [x] 2. Connect preview to the warehouse report. Done when a cached or corrected game can progress through pregame and final to publication on the same path, including failed refreshes and retained analysis tabs.

## Files / areas
Native game components in frontend/src/live, Game Detail integration and frontend/e2e/live-native.spec.js.

## Data / contracts
Keep the native development entry on the canonical game route until cutover. Use the existing seven-day retention and full snapshot GET outside collection. Published warehouse data wins. Limit demand to the visible selected game. Keep one game subscription. Use existing normalized data and render missing or delayed information honestly.

## Testing
Run the root build, offline live client checks, focused lint and local-only Playwright scenarios for the steps. Check navigation, keyboard access and mobile layout. Run responsive coverage at completion.

## Notes for the AI
Preserve historical game reports, the external production handoff and the separate master branch. No remote effects.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2455,"specSha256":"fdbad7045a3b8b2ee0f336bb60a670ea3e251b5bb29a4f615215384448a75ac9","branch":"refs/heads/feature/game-detail-and-published-results","head":"bce5f53b0acba600d27a7e94f9a064e1572ab62d","baseRef":"refs/heads/live","baseCommit":"bce5f53b0acba600d27a7e94f9a064e1572ab62d","sourceTree":"d1c25281cb81957c8c02a1cd08d3c3d77503ff37","absentOptional":[]} -->
