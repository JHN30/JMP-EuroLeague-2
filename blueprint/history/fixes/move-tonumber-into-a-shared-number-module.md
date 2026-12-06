# Fix: Move toNumber into a shared number module

**Type:** Fix
**Status:** verified
**Branch:** `fix/move-tonumber-into-a-shared-number-module`

## The problem

The frontend reads API numbers (which can be `null`, missing or numeric strings) with one rule: missing or non-numeric
becomes `null`, everything else becomes a `Number`. That rule is written out eight times under four names:

| Copy | Where | Used by |
| --- | --- | --- |
| `toNumber` | `lib/comparisonMath.js` (exported) | `comparisonMath` itself, `season/seasonContext.js` |
| `statNumber` | `players/playerOverview.js` (exported) | 9 player and compare files |
| `statNumber` | `leaders/leaderData.js` (exported) | `PlayersLeaders`, `useLatestRound`, `CompareTeamOverview` |
| `statNumber` | private in `comparisons/CompareRosters.jsx`, `teams/TeamPage.jsx`, `teams/TeamRosterSection.jsx` | their own file |
| `num` | private in `games/teamComparison.js` | its own file |
| `isNumber` (boolean) | private in `standings/AdvancedStandingsView.jsx` and `standings/advancedVisuals.jsx` | their own file |

`toNumber` lives in the comparison math module, so `seasonContext` imports comparison code just to read a number, and
player code imports the rule from `playerOverview`.

The copies differ only in `Number.isNaN` vs `Number.isFinite`. That matters only for `Infinity`, which JSON cannot carry,
so it doesn't change what any page shows.

## The fix

- Add `frontend/src/lib/number.js` with the one `toNumber` (the `comparisonMath` version and its comment).
- `comparisonMath.js` and `seasonContext.js` import it from there.
- Delete every `statNumber` definition and import `toNumber` in its place. Rename the call sites (a mechanical rename;
  18 files).
- `teamComparison.js`: delete `num` and call `toNumber`.
- The two standings files: delete `isNumber` and write `toNumber(x) !== null`.

No other changes. Callers keep their own formatting, rounding and fallbacks. `format.js` keeps its own `Number(value)`
handling, because its formatters treat `null` and non-numbers differently on purpose.

Must not break: every page that shows numbers. Because this reaches shared code on many pages, run the full browser
suite.

## Build steps

- [x] **One shared `toNumber`.** Create `lib/number.js`, point every copy listed above at it, and delete the copies.
  Done when `grep -rnE "function (statNumber|toNumber|isNumber)|const (num|isNumber|statNumber) = \(" frontend/src` finds
  only `lib/number.js`, and lint, build and the full browser suite (`npm run test:browser`, on the local DB) pass.

## Verify

- `cd frontend && npm run lint` and `npm run build`.
- `cd frontend && npm run test:browser`, after `/api/health` reports `"target":"local"`.
- Manual: open a player page, a team page, Leaders, Advanced standings and a Compare page. The numbers should look the
  same as before, with `—` where a value is missing.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2941,"specSha256":"a40dca5680bfcff3353bd63da8239c7b7ca3a8769de14b4618479547df3c70d1","branch":"refs/heads/fix/move-tonumber-into-a-shared-number-module","head":"d9fcb27a7ac5e3f2c9d5b73ff9d6f21c166800ca","baseRef":"refs/heads/master","baseCommit":"d9fcb27a7ac5e3f2c9d5b73ff9d6f21c166800ca","sourceTree":"30b4472e390c78c010d15e19ee476d82d0960123","absentOptional":[]} -->
