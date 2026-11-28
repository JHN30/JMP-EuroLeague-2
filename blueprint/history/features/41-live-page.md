# Feature: Live page

**From build-plan:** feature 41
**Build attempt:** 1
**Status:** verified
**Branch:** `feature/live-page`

## Goal

A Live tab between Home and Overview for the current season. On a day with games it sends the visitor, in the same tab, to the separate live-games app at `LIVE_URL` (a free Render service). On other days it shows the upcoming games. The live app is a separate project; this feature only adds the way in.

## In scope

- Backend: read and check `LIVE_URL`, and serve it at `GET /api/live`.
- Frontend: the `/:season/live` page, with these states:
  - loading
  - "Opening live games…" plus the same-tab replace
  - no games today, showing upcoming games
  - error with retry
  - an older season's address sending the visitor to the current season's
- The Live tab in the desktop/tablet tab row and in the phone menu (with an icon), for the current season only.
- Browser coverage for the page, and updated tab counts in the existing nav specs.
- Added on request after Steps 1–4: wait on this site's own "Opening live games…" screen until the live app has woken (instead of Render's waiting page), and pass this site's current theme to the live app.
- `README.md` and `backend/.env.example` describe `LIVE_URL` (the example line is already there, uncommitted; this feature commits it).

## Out of scope

- Any change to the live app, its name or its Render service. The live app's own part (a `GET /api/health` route answering `{"status":"ok"}`, and reading `?theme=`) is the user's; the handoff gives them the snippets.
- Showing live scores in this site.
- Passing a game, season or competition to the live app (it needs nothing from us for now).
- A Live tab for older seasons or EuroCup seasons.
- Changing Home's Upcoming games panel.

## Build loop

`workflow.stepReview` is `feature`: build all steps, then present one review packet. `workflow.checkpointCommits` is `disabled`, so no checkpoint commits. `/complete` makes the final feature commit. Split the packet if the diff becomes too large to read.

## Build steps

- [x] **Step 1 - `LIVE_URL` and `GET /api/live`** - In `backend/src/config/env.ts`, read `LIVE_URL` with the existing `required` helper and check it: an `http(s)` `URL` whose protocol is `https:`, with no username or password. Keep it as `url.href`, so the trailing slash in the example is fine. An invalid or missing value throws `LIVE_URL must be an https URL` / `LIVE_URL is required` at startup, as the other variables do. Add `LIVE_URL` to `ENV`. In `backend/src/index.ts`, add `app.get("/api/live", …)` next to the health routes, answering `{ "url": ENV.LIVE_URL }`. It never touches the database and sits outside `responseCache`. Add a comment line above `LIVE_URL` in `backend/.env.example` and a line in the README's environment section. *Done when:* `cd backend && npm run build` passes, and a dev backend answers `GET /api/live` with the configured address.
- [x] **Step 2 - Today's-games rule and the Live page** - Add `frontend/src/live/liveWindow.js` with `hasGameStillToFinishToday(games, now)`. It is true when some game has a `scheduledAt` on `now`'s local calendar day, `status` other than `postponed`/`cancelled`, `played` not true, and `now < tip-off + 2.5 h`. Add `getLiveUrl()` to `frontend/src/lib/api.js`. Add `frontend/src/live/LivePage.jsx` and the `live` route in `App.jsx`. The page:
  - **Older season:** when the current season (from `useDefaultSeasonCode`) is known and differs from `:seasonCode`, it `Navigate replace`s to `/<current>/live`.
  - **Today's games:** it reads them through the same query Home's Upcoming games uses (`["games", seasonCode, "scheduled", "asc"]`, `status: "scheduled", order: "asc", limit: 10`), so both pages share one cached answer.
  - **A game still to finish today:** it shows "Opening live games…" (a `role="status"` message plus a plain "Open live games" link) and calls `window.location.replace(url)` once the live URL has loaded.
  - **Otherwise:** a page header "Live" with one short line ("No games today. Live scores open here on game days.") above `<UpcomingGames />`.
  - **Loading and errors:** loading shows a status. A failure of the games, default-season or live-URL query shows the shared error state with retry.
  - **Title:** `useDocumentTitle("Live")`.

  *Done when:*
  - `/<current>/live` on a day without games shows the upcoming games.
  - With the clock set to a game day, it shows the message and lands on the live app, and Back returns to the page before.
  - An older season's `/live` lands on the current season's.
  - Frontend build and lint pass.
- [x] **Step 3 - The Live tab** - Add `{ label: "Live", path: "live" }` to `TABS` between Home and Overview, and `IconBroadcast` to `SiteMenu`'s `TAB_ICONS`. `NavBar` and `SiteMenu` leave the Live tab out unless `:seasonCode` equals the resolved current season; while that is still loading, it is left out. Check that the eleven tabs fit on one row without sideways scroll at 640, 768 and 1024px. Tighten the tab spacing only below `lg` if they don't, and update the NavBar comment that says "Ten tabs". *Done when:* the current season shows Live second in the tab row and the phone menu, an older season shows the ten tabs as before, and the row fits at 640/768/1024px.
- [x] **Step 4 - Browser coverage** - Add `frontend/e2e/live.spec.js`:
  - It uses a fixed `timezoneId`, `page.clock`, and `page.route` on the live app's origin (read from `/api/live`) answering a stub page, so the real Render service is never called.
  - Its cases are:
    - the tab is shown for the current season and hidden for an older one
    - an older season's `/live` goes to the current season's
    - a game day shows "Opening live games…" and then reaches the stub
    - Back afterwards returns to the page before
    - a day without games shows the Upcoming games panel

  Update the tab counts and lists in `responsive.spec.js` and `phone-menu.spec.js` (11 on the current season) and add Live to `urls-and-titles.spec.js` if it lists every tab. *Done when:* `live.spec.js`, `responsive.spec.js`, `phone-menu.spec.js` and `urls-and-titles.spec.js` pass against the local database.
- [x] **Step 5 - Wait for the live app to wake** - Backend: `GET /api/live/status` fetches `new URL("api/health", ENV.LIVE_URL)` server-side with a 10 s timeout and answers `{ "ready": true }` only when that reply is a 2xx whose JSON body has `status: "ok"`, otherwise `{ "ready": false }` (Render's waiting page, a timeout or a network error are all "not ready"; never a 5xx). It sends `Cache-Control: no-store` and sits outside `responseCache`; concurrent checks share one outgoing request. Frontend: on a game day the page polls it every 3 s (`getLiveStatus` in `api.js`) and only replaces itself with the live app once it is ready. The screen reads "Opening live games…" with "The live scores service is starting up. This can take up to a minute."; after 90 s it adds "This is taking longer than usual." and a "Go to live games anyway" link (also a replace). The old always-visible "Open live games" link goes. *Done when:* with the status answering not ready the page stays on the message, it leaves as soon as the status turns ready, and the slow line and link appear after 90 s; backend build, frontend build and lint pass.
- [x] **Step 6 - Pass the theme** - Every replace to the live app adds `theme=light` or `theme=dark` to the live address, from the theme this site is showing (`document.documentElement.dataset.theme`, which already follows the viewer's choice or, without one, their system), keeping any query the address already has. *Done when:* a viewer on the light theme lands on `…?theme=light`, on the dark theme on `…?theme=dark`, covered in `live.spec.js`.

## Files / areas

- `backend/src/config/env.ts`, `backend/src/index.ts`, `backend/.env.example`, `README.md`
- `frontend/src/lib/api.js`, `frontend/src/App.jsx`
- `frontend/src/live/LivePage.jsx`, `frontend/src/live/liveWindow.js` (new)
- `frontend/src/season/sections.js`, `frontend/src/season/NavBar.jsx`, `frontend/src/season/SiteMenu.jsx`, possibly `frontend/src/index.css` (tab spacing only)
- `frontend/e2e/live.spec.js` (new), `frontend/e2e/responsive.spec.js`, `frontend/e2e/phone-menu.spec.js`, `frontend/e2e/urls-and-titles.spec.js`

## Data / contracts

- `GET /api/live/status` → `200 { "ready": boolean }`, `Cache-Control: no-store`. It reads only `${LIVE_URL}api/health`, a fixed address from configuration, so it cannot be pointed elsewhere by a request.
- The live app's side (the user's): `GET /api/health` → `200 {"status":"ok"}` once it is up; `?theme=light|dark` on load, any other value ignored.
- `GET /api/live` → `200 { "url": string }`, where `url` is the checked `LIVE_URL` (`https:`, no credentials). There is no error shape of its own: the server does not start without a valid value. The address is public, not a secret. It is configuration from the server, never from the request, so there is no open redirect.
- No database, schema or games-API change. The page reads the existing games list fields `scheduledAt` (UTC ISO or null), `played`, `status`.
- The only parameter passed to the live app is `theme` (`light` or `dark`).

## Testing

- No unit test runner is configured, so the today's-games rule is covered by the browser spec with a fixed clock and time zone.
- Browser tests run only against the local database (`/api/health` must report `"target":"local"`). Run the four specs named in Step 4, not the full suite. Step 3 changes the shared nav, but `responsive.spec.js` and `phone-menu.spec.js` cover it.
- Run `cd backend && npm run build`, `cd frontend && npm run build`, and `cd frontend && npm run lint`.
- Manual check: on `npm run dev`, open Live on the current season and an older one. On the phone menu at 390px, Live is second with its icon.

## Notes for the AI

- **Render settings:** the server refuses to start without `LIVE_URL`. Before deploying, `LIVE_URL` must be set in the Render service's environment. Say this in the handoff, and never open the real `.env`.
- **Same-tab replace:** use `location.replace`, not `assign`, so the `/live` entry is replaced and Back does not loop into the live app. Render's free plan answers a sleeping service at once with its own waiting page, so the page must not leave until `/api/live/status` says ready (Step 5).
- **Deploy order:** the live app's `/api/health` must be live before this ships, or every game day waits the full 90 s and needs the "anyway" link. Check that no Cloudflare cache rule covers `/api/live/status`.
- **Why 2½ hours:** results arrive when the pipeline loads them, and Cloudflare can hold the current season's data for up to 2 hours. Without the limit, a finished game with no result yet would keep sending visitors away until midnight. Keep this constant in `liveWindow.js`; Home's `roundStatus` 2 h estimate is a separate wording rule.
- **One shared list:** use Home's exact upcoming-games query key and limit so both read one cached list. Ten unplayed games always include any of today's still-to-finish games unless ten older overdue games sit ahead of them, which does not happen in the loaded seasons. Check this on the local data and say so.
- **Current season:** this is `useDefaultSeasonCode` (the season the site opens on). EuroCup seasons are never the default, so they never show the tab.
- **Shared components:** `UpcomingGames` is reused unchanged. If the page needs it to differ, add an opt-in prop and leave Home as it is. Report the shared nav files touched.
- **Independent review:** this is not a sensitive change (no auth, no user input, no stored data, and the redirect target is server configuration). The `when-sensitive` gate is not selected.

## Implementation notes

- Step 3 fit: eleven tabs overflowed the 640px row by 28px, so tab labels are 13px below `md` (640–767px); from 768px they are unchanged. The phone menu on a screen under 592px tall (320×568) was 36px too tall with eleven rows, so there its rows are 40px (the floor `phone-menu.spec.js` already allowed) and the footer's decorative "Season" label is hidden; taller phones are unchanged.
- Step 4: Playwright will not read a page that is already leaving, so the game-day case holds the page's `/api/live` request (not the live app's) to see "Opening live games…" before the replace.
- Local data check: the current season's next ten unplayed games start 3 December 2026 with no overdue games ahead of them, so the shared ten-game list holds every one of a game day's games.
- Development uses the live app's own dev server: outside production the backend reads `LIVE_DEV_URL` (http or https, no credentials) when it is set, else `LIVE_URL`; production always uses `LIVE_URL` (https). Added on request so local testing never reaches the deployed app.
- Steps 5–6: the dev backend's `/api/live/status` answers `{"ready":false}` with `Cache-Control: no-store` until the live app has `/api/health`. `live.spec.js` (8 tests) answers the status itself, so it never wakes the real service.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":13082,"specSha256":"a2cce07afe5344a7e8c4fa999944977bd201589880aaab03eb4416a02130684f","branch":"refs/heads/feature/live-page","head":"0704bb0a6e96be16dcc99f3bde3321cb905d1bda","baseRef":"refs/heads/master","baseCommit":"0704bb0a6e96be16dcc99f3bde3321cb905d1bda","sourceTree":"a9f6f2bdc81104d50128d68004fa57b3048e1574","absentOptional":[]} -->
