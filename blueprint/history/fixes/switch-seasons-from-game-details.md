# Fix: Switch seasons from game details

**Type:** Fix
**Status:** verified
**Branch:** fix/switch-seasons-from-game-details

## The problem

Impeccable F19. The season selector keeps the game segment when it changes the year. Game numbers are local to a season. Switching from Barcelona vs Virtus in 2026-27 to 2025-26 opens Monaco vs Real Madrid because both use game 178.

## The fix

When the current route is a game detail, navigate directly to the selected season's Home page. Drop the game identifier, query and fragment. Preserve the existing behavior on all other routes, including the Games list.

## Build steps

- [x] Update the shared season selector and add focused browser coverage. Done when both the desktop header and phone menu take game 178 to the selected Home, browser Back returns to the original game, and switching seasons from the Games list stays on Games.

## Verify

- Confirm local API health before Playwright. Run `npx playwright test urls-and-titles.spec.js` in `frontend`.
- Start on `/2026/games/178`, switch to 2025-26 and confirm `/2025/home` on phone and desktop. Check Back and the Games list.
- Run frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1173,"specSha256":"b238b603fc51a29e5befc4d09b366787da1e625c5807a91c9b8cd461436b5389","branch":"refs/heads/fix/switch-seasons-from-game-details","head":"123cde2e53ad6d7dd648656ba396e0f9477287f9","baseRef":"refs/heads/master","baseCommit":"123cde2e53ad6d7dd648656ba396e0f9477287f9","sourceTree":"3f81293fb937e8aed00353233a92d60a4511a05d","absentOptional":[]} -->
