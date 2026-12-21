# Fix: Visible mobile game tabs

**Type:** Fix
**Status:** verified
**Branch:** fix/visible-mobile-game-tabs

## The problem

Impeccable F18. The scrolling game strip hides later sections on narrow screens.

## The fix

Wrap the game detail tabs on narrow screens while retaining full labels, active state, existing keyboard navigation and the desktop row.

## Build steps

- [x] Verify full visibility and touch access at phone widths, keyboard selection, direct links, desktop layout and the single preview tab.

## Verify

Confirm local API health. Run game-overview.spec.js game-box-score.spec.js game-flow-layout.spec.js game-team-comparison.spec.js game-shooting.spec.js game-rotations.spec.js game-play-by-play-layout.spec.js urls-and-titles.spec.js game-shooting-layout.spec.js game-matchup-header.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":882,"specSha256":"78c2ca03200a8200eec96b6aefa5206e31d05fb6a18fd902c132eb6e0ef56206","branch":"refs/heads/fix/visible-mobile-game-tabs","head":"dacc29bc22ad5a6c802a6e905bb3346453b1061f","baseRef":"refs/heads/master","baseCommit":"dacc29bc22ad5a6c802a6e905bb3346453b1061f","sourceTree":"0799cee50ea825f82271047fea396690a92b749d","absentOptional":[]} -->
