# Fix: Keep season pages open after a failed refresh

**Type:** Fix
**Status:** verified
**Branch:** `fix/keep-season-pages-open-after-a-failed-refresh`
**Fixes:** F-04, F-05

## The problem

`frontend/src/season/SeasonLayout.jsx` shows a full-screen error whenever the season catalog query reports an error. After a failed background refresh, React Query still holds the last successful catalog. The error screen replaces navigation and unmounts the current page anyway. The audit reproduced this on Teams after returning to a tab with a stale catalog and receiving a 503.

`render.yaml` omits `LIVE_URL` from the `jmp-euroleague` service. The production backend requires an HTTPS live app URL at startup. A new Render Blueprint therefore has no setup prompt for a required setting, and the service can fail to start.

## The fix

Use the cached catalog to validate the route and render the season layout whenever catalog data is available. Keep the existing loading state and retryable full-screen error when no catalog has loaded. Base eligibility for the unsupported-season redirect on the available catalog so a background refresh error cannot disable the fallback. Keep the existing redirect destinations and URL behavior.

Declare `LIVE_URL` with `sync: false` under the web service's `envVars`. Render prompts for the public HTTPS address of the separate Live app during initial Blueprint creation and leaves the setting to the dashboard for existing services. This keeps the address configurable for each service and avoids overwriting an existing value with the example URL. Document both setup paths in `README.md`. Keep the backend's production validation and local `LIVE_DEV_URL` behavior. [Render Blueprint YAML reference](https://render.com/docs/blueprint-spec#setting-environment-variables)

## Build steps

- [x] **Keep the season layout usable on a failed refresh.** Update the catalog guards in `SeasonLayout.jsx` and add focused Playwright coverage. Done when an already loaded season page, its navigation, and its season selector remain usable after the stale catalog refresh exhausts its retries. An initial catalog failure still offers Retry, and a successful retry opens the requested season page.
- [x] **Declare the live app URL in the Render Blueprint.** Update `render.yaml` and document where the operator supplies the URL in `README.md`. Done when the `jmp-euroleague` service declares `LIVE_URL` with `sync: false`, and the README describes the creation prompt and where to add the value if an existing service lacks it.

## Verify

- In Playwright, load the Teams page, advance the browser clock past the query's five-minute stale time, intercept the catalog request with a 503, and trigger a visibility change. Observe the refetch and its failed retries before asserting that Teams and the season selector are still usable.
- In a fresh browser context, fail the initial catalog request, confirm the full-screen error and Retry button, then restore the catalog response and verify that Retry opens Teams.
- Check `/api/health` reports `"target":"local"` before running the focused Playwright regression. Run `npm --prefix frontend run lint` from the repository root.
- F-04 passed the two focused regression tests again during `/complete`, and the prior audit closed the finding after 11 targeted browser checks, lint, and a production frontend build.
- For F-05, validate the `LIVE_URL` declaration against the Render Blueprint reference and confirm it matches the production setting read by `backend/src/config/env.ts`. Check YAML structure using an available local parser or validator and run the backend build. Verification uses local files and build output. Render service creation, dashboard changes, and deployment are outside this repair.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3780,"specSha256":"2de56ff72f95b4ba1bb6ac02f6fdc2c431f72bfe8909eee6004912183bd0d3e8","branch":"refs/heads/fix/keep-season-pages-open-after-a-failed-refresh","head":"ed9f4b16291b34ca7768f0fdb1ff6339f13a16ab","baseRef":"refs/heads/master","baseCommit":"ed9f4b16291b34ca7768f0fdb1ff6339f13a16ab","sourceTree":"4d8402f74398ddafa72bd01c14a9d76c3a36912b","absentOptional":[]} -->

## Findings

### keep-season-pages-open-after-a-failed-refresh/F-04 [P1] closed - A failed season refresh takes down the app shell

**File:** frontend/src/season/SeasonLayout.jsx:120
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** A failed background catalog refresh sets `isError` even while the last successful catalog remains cached. The full-screen error replaces navigation and unmounts the current page. Reproduced in Chromium with Teams already loaded and a 503 on the stale catalog refresh.
**Suggested fix:** Keep rendering from the cached season catalog and reserve the full-screen error for when there is no usable catalog.
**Resolution:** Closed by `/audit current` on 2026-12-02. The layout keeps rendering from the cached catalog after a failed refresh and keeps Retry for a first-load failure. All 11 focused Playwright checks passed against the local API, including the refresh failure and recovery tests. An unsupported-season browser check also confirmed the redirect preserves the query and hash. Frontend lint and the production build passed.

### keep-season-pages-open-after-a-failed-refresh/F-05 [P1] closed - A fresh Render deployment lacks the required live app URL

**File:** render.yaml:11
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The blueprint has no `LIVE_URL` entry. Production configuration requires it before Express starts (`backend/src/config/env.ts:41`). A service created from the blueprint therefore needs separate environment configuration before its health check can succeed. The existing service's configuration was outside the review.
**Suggested fix:** Declare `LIVE_URL` in the blueprint and supply its public address or prompt for it during service setup.
**Resolution:** Closed by `/audit current` on 2026-12-02. A local YAML parse confirmed that the only configuration change is one `LIVE_URL` entry with `sync: false` on `jmp-euroleague`. This matches the production backend's required variable and Render's documented initial Blueprint prompt. The README covers both initial setup and existing services. The backend build passed with temporary output. Verification covered the repository configuration and local build.
