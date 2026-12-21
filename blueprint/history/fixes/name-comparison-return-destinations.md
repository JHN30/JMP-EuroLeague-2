# Fix: Name comparison return destinations

**Type:** Fix
**Status:** verified
**Branch:** fix/name-comparison-return-destinations

## The problem

Impeccable F14. Picker links say Games or Players and the phone back link shows Compare even when returning to a game.

## The fix

Use explicit Choose teams, Choose players and Back to game actions on comparison links and in the sticky header. Leave other pages unchanged.

## Build steps

- [x] Match visible and accessible actions to their destinations. Verify phone and desktop links, including game returns and narrow layouts.

## Verify

Confirm local API health. Run compare.spec.js game-overview.spec.js phone-menu.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":747,"specSha256":"26f3ee4b86eaf7a49ffe5e9b89c792719423b7e611bdc3a045ad806f66b51f9c","branch":"refs/heads/fix/name-comparison-return-destinations","head":"5f0b0abd0ca3e1e39bacf0e41e6d8a5ce8c7c061","baseRef":"refs/heads/master","baseCommit":"5f0b0abd0ca3e1e39bacf0e41e6d8a5ce8c7c061","sourceTree":"c5452e897c6b4642a72537fa72a393657163e48f","absentOptional":[]} -->
