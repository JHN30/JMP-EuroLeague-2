# Fix: Mount the Live page's waiting state only on game days

**Type:** Fix
**Status:** verified
**Branch:** `fix/mount-the-live-pages-waiting-state-only-on-game-days`

## The problem

`LivePage` (`frontend/src/live/LivePage.jsx`) keeps the game-day waiting state alive when no game day is running, then
resets it by hand. It uses:

- `windowCount`, which goes up each time a game day starts, so the readiness query gets a fresh key.
- `wasGameDay`, compared with `gameDay` during render, which calls `setState` mid-render to reset `slow` and bump the
  count.
- `enabled: gameDay` on the status query, and `if (!gameDay)` guards in both effects.

That is React's "adjust state when a prop changes" workaround, used where an ordinary mount and unmount gives the same
result. All of this state only exists for game days. A component mounted only on a game day gets a fresh timer, a fresh
`slow` flag and a fresh readiness check whenever it mounts, and stops all of them when it unmounts.

## The fix

Move the game-day waiting logic into a child component, `LiveGameDay`, in the same file. `LivePage` renders it only
when `gameDay` is true. The child owns:

- the readiness query (`["live-status"]`, `gcTime: 0`, `retry: false`, polling every `POLL_MS` until `ready`), so
  nothing old is cached for the next game day;
- the `slow` flag and its `SLOW_MS` timer;
- the effect that opens the live app on `ready`, after re-checking the actual time (it calls `refreshNow` when the
  window has already ended);
- the error state for the live URL and the `OpeningLiveGames` panel.

`LivePage` keeps the clock, the season redirect, the games query and the live-URL query, which still loads early so
it is ready when a game day starts. Delete `windowCount`, `wasGameDay` and the render-time `setState`, along with the
`gameDay` guards, which the mount condition now covers.

Must not break (each is covered by `frontend/e2e/live.spec.js`):

- Waiting message, then redirect with `location.replace`, and Back returns to the page before Live.
- Theme param on the live address.
- "Taking longer" message and the "Go to live games anyway" link after 90 s.
- Entering a game day at the viewer's midnight without a reload.
- When the window ends while the check is pending, the page returns to the schedule, a late `ready` is ignored, and
  checking stops.
- A late `ready` that lands after the cutoff but before the next clock tick does not redirect.
- Postponed or long-overdue games don't count. The no-games day shows Upcoming games.

## Build steps

- [x] **Extract `LiveGameDay`.** Move the status query, `slow` timer, redirect effect and the game-day render branch
  into the child component. Render it from `LivePage` only on a game day, then remove the window-tracking state.
  Done when `LivePage.jsx` has no `windowCount`, `wasGameDay` or render-time `setState`, and every test in
  `live.spec.js` passes on the local DB, with lint and build clean.

## Verify

- `cd frontend && npx playwright test live.spec.js`, after `/api/health` reports `"target":"local"`.
- `cd frontend && npm run lint` and `npm run build`.
- Manual: open `/<current season>/live` on a day without games. It shows "No games today" and the upcoming games.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3226,"specSha256":"1661ddf7b90a0afe3d14274da91365bf9f3947e8bdc0defe3c50c2dc203042e7","branch":"refs/heads/fix/mount-the-live-pages-waiting-state-only-on-game-days","head":"7cd3964930800b692107fcad2adf8c0218677eb2","baseRef":"refs/heads/master","baseCommit":"7cd3964930800b692107fcad2adf8c0218677eb2","sourceTree":"75604de290a4d2556e2ccf55ca32bda34cf255fc","absentOptional":[]} -->
