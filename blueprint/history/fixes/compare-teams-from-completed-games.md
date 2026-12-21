# Fix: Compare teams from completed games

**Type:** Fix
**Status:** verified
**Branch:** fix/compare-teams-from-completed-games

## The problem

Impeccable F3. A fan checking a final score must reselect both clubs to compare their season performance. The game's Team comparison tab covers just that game.

## The fix

- Operate mode. In the shared score header, place a centered secondary link labeled "Compare these teams this season" below the round and date, above venue details. Keep the score prominent and the link visible across all game tabs.
- Open Compare Overview in the same tab with the current season, home club first, road club second, game number and game phase. Keep Statistics one click away, reuse Compare's phase fallback and provide the existing return path to the result.
- Use the existing theme, focus and touch patterns. Let the label wrap on narrow screens. Render the link for played games with both club codes, including past seasons, independently of box score availability.
- Preserve the single-game Team comparison tab and the existing unplayed game preview. No API or global navigation changes.

## Build steps

- [x] Add the header link and focused browser coverage. Done when desktop and phone users can open the correct pair from a completed game and return to that result, including from a non-regular-season game.

## Verify

- Confirm local API health before Playwright. Check the completed-game header, tab changes, Compare Overview, phase, Statistics, return link and unchanged upcoming preview.
- Run the relevant game and comparison specs, responsive coverage, frontend lint and root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1635,"specSha256":"06a5e5400371d3fba1e583a17722d472898b62f42e93835c32fafe5539aa89c5","branch":"refs/heads/fix/compare-teams-from-completed-games","head":"76ef13ac339628cc5a8fabf815065ae2368a4f9b","baseRef":"refs/heads/master","baseCommit":"76ef13ac339628cc5a8fabf815065ae2368a4f9b","sourceTree":"e1d065a89a53da42eb67bb054ef741df64109172","absentOptional":[]} -->
