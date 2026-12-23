# Feature: Dashboard and Overview

**From build-plan:** feature 42g
**Build attempt:** 1
**Status:** verified
**Branch:** feature/dashboard-and-overview
**Integration branch:** live

## Goal
Port the live dashboard, key plays and players, score evolution, shooting summary and links to detail tabs. Include countdown, starting fives, period scores, fouls, timeouts and game facts as available.

## Design reference
Use the sibling live demo's game views with this site's panels, navigation, responsive breakpoints and theme tokens.

## In scope
Port the live dashboard, key plays and players, score evolution, shooting summary and links to detail tabs. Include countdown, starting fives, period scores, fouls, timeouts and game facts as available.

## Out of scope
Production cutover, other plan leaves, changes to the live collection window and demo deployment.

## Build loop
Continuous through 42k. One review packet per feature and no checkpoint commits. Integrate locally into live.

## Build steps
- [x] 1. Integrate the tab strip and Overview. Done when pregame timing, team lineups and game facts work on the native game path.
- [x] 2. Build the dashboard. Done when key plays, leaders, shooting and score evolution share the current snapshot and links open available tabs.

## Files / areas
Native game components in frontend/src/live, Game Detail integration and frontend/e2e/live-native.spec.js.

## Data / contracts
Map schedule and full game snapshots to the demo’s presentation model. Enable each detailed destination with its own plan leaf. Keep one game subscription. Use existing normalized data and render missing or delayed information honestly.

## Testing
Run the root build, offline live client checks, focused lint and local-only Playwright scenarios for the steps. Check navigation, keyboard access and mobile layout. Run responsive coverage at completion.

## Notes for the AI
Preserve historical game reports, the external production handoff and the separate master branch. No remote effects.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2021,"specSha256":"2c3b987f46671bd1f2619f850b926f24227ed151e422c881ef13e7343bd44c9a","branch":"refs/heads/feature/dashboard-and-overview","head":"64768120646ad8a78b05ef118c792a27972d4ec5","baseRef":"refs/heads/live","baseCommit":"64768120646ad8a78b05ef118c792a27972d4ec5","sourceTree":"37128e2adda10d92986dfbe6292888595b7b0145","absentOptional":[]} -->
