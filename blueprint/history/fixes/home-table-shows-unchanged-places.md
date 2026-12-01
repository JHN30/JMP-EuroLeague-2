# Fix: Home table shows unchanged places

**Type:** Fix
**Status:** verified
**Branch:** fix/home-table-shows-unchanged-places

## The problem

Home's League table shows ▲/▼ moves since the previous round, but a club that held its place shows nothing, so its row
looks empty next to the others.

## The fix

In `frontend/src/dashboard/StandingsSnapshot.jsx`, a club whose place is unchanged since the previous round shows a
small muted dash ("–") in the move slot, the way the BBC and ESPN tables mark no change, with "no change since Round N"
for screen readers. A club with no comparison (the first round, a club whose group changed, a race that did not load)
stays blank, so the dash never claims a comparison the data doesn't have. The slot keeps its width either way.

## Build steps

- [x] 1. **No-change dash.** Done when every club that held its place shows a muted dash with "no change since Round
  N" for screen readers, clubs without a comparison stay blank, and the arrows and records still line up.

## Changes made during implementation

- **The move column is centred** (was right-aligned), so a dash and an arrow share one centre line.
- **`home-layout.spec.js`'s side-by-side panel test now waits for the cards to settle** before comparing heights: it
  failed once while the photos were still revealing, then passed 3 of 3 on rerun.

## Verify

- `cd frontend && npm run lint`; `npm run build` at the root.
- Browser (local DB only): extend `home-form-chart.spec.js`'s League table move test so an unchanged club reads "no
  change since Round N"; run `home-form-chart.spec.js home-layout.spec.js`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1624,"specSha256":"f14eaf7a2005e3c9c78d8e2f6dc11cf33c6f6637123466b2384b1c4f3becb172","branch":"refs/heads/fix/home-table-shows-unchanged-places","head":"79c00308b003286e22c87ed96b8a3acdd029f216","baseRef":"refs/heads/master","baseCommit":"79c00308b003286e22c87ed96b8a3acdd029f216","sourceTree":"33ebefa147e14482d42345074ef98c2ebadd12ca","absentOptional":[]} -->
