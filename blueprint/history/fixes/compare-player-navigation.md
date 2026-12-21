# Fix: Compare player navigation

**Type:** Fix
**Status:** verified
**Branch:** fix/compare-player-navigation

## The problem

Impeccable F1. Top scorers and Rosters changed the Compare URL to a player pair while the page kept the previous clubs. Refreshing the browser showed the correct players.

## The fix

Use the current URL for the comparison type and pair. Reset the comparison when the pair changes, keep the picker focused when switching types, and show the loading skeleton while linked players resolve. A quick second pick must preserve the first choice.

## Build steps

- [x] Repair comparison navigation and cover both links in Playwright. Done when the two player profile links match the URL on click, Forward and reload, Back restores the clubs, and switching picker tabs keeps keyboard focus.

## Verify

- Open `/2026/compare?teamA=BES&teamB=ULK&game=181`. Use the Top scorers comparison and repeat from Rosters. Check both players, Back, Forward and reload on desktop and phone.
- Confirm `/api/health` reports `local`, then run `npx playwright test compare.spec.js compare-layout.spec.js compare-team-layout.spec.js compare-player-layout.spec.js --workers=2` in `frontend`.
- Run `npm --prefix frontend run lint` and the root `npm run build`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1265,"specSha256":"112cee2cef8ef20d75c5ba668c99bd2b35cae7aa457feae7134be12d4e4cab0d","branch":"refs/heads/fix/compare-player-navigation","head":"c2e97bc7fe33dfdbd93332e0ef016bee3e305d24","baseRef":"refs/heads/master","baseCommit":"c2e97bc7fe33dfdbd93332e0ef016bee3e305d24","sourceTree":"3f1584ce3f334e01fbc2fe9ccc7677bc8a87afd0","absentOptional":[]} -->
