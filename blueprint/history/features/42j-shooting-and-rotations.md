# Feature: Shooting and Rotations

**From build-plan:** feature 42j
**Build attempt:** 1
**Status:** verified
**Branch:** feature/shooting-and-rotations
**Integration branch:** live

## Goal
Shot charts, zones, team, period and player filters, on-court stints, substitutions, plus/minus and lineups with appropriate missing-data states.

## Design reference
Use the sibling live demo's game views with this site's panels, navigation, responsive breakpoints and theme tokens.

## In scope
Shot charts, zones, team, period and player filters, on-court stints, substitutions, plus/minus and lineups with appropriate missing-data states.

## Out of scope
Production cutover, other plan leaves, changes to the live collection window and demo deployment.

## Build loop
Continuous through 42k. One review packet per feature and no checkpoint commits. Integrate locally into live.

## Build steps
- [x] 1. Add the shooting tab. Done when shot and zone courts respect team, shooter and period selections and missing locations are explained.
- [x] 2. Integrate rotations. Done when substitutions, lineups, stints and plus/minus can be inspected with clear incomplete states.

## Files / areas
Native game components in frontend/src/live, Game Detail integration and frontend/e2e/live-native.spec.js.

## Data / contracts
Reuse normalized shot coordinates, ordered play IDs and box score starter flags. Use team identifiers for matching, display codes for labels. Keep one game subscription. Use existing normalized data and render missing or delayed information honestly.

## Testing
Run the root build, offline live client checks, focused lint and local-only Playwright scenarios for the steps. Check navigation, keyboard access and mobile layout. Run responsive coverage at completion.

## Notes for the AI
Preserve historical game reports, the external production handoff and the separate master branch. No remote effects.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1917,"specSha256":"efbcd65fd30bc0ff20f49955a5119b6866a222195f5022de9cc6e8ea2a0bef65","branch":"refs/heads/feature/shooting-and-rotations","head":"54a4cf4b9534d822eaeedbb95d93334b3ee166d0","baseRef":"refs/heads/live","baseCommit":"54a4cf4b9534d822eaeedbb95d93334b3ee166d0","sourceTree":"3fe469c3f4d45284f36aebab02196ea9e4940c44","absentOptional":[]} -->
