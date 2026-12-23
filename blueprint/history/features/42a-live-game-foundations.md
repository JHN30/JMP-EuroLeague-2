# Feature: Live game foundations

**From build-plan:** feature 42a
**Build attempt:** 1
**Status:** verified
**Branch:** feature/live-game-foundations
**Integration branch:** live

## Goal

Prove offline which sources one EuroLeague game needs as viewers arrive and leave. Keep the current Live redirect and production behavior unchanged.

## In scope

- Canonical game identity across the site, the live demo and the warehouse.
- A deterministic per-game decision for off, score only and full live, with the timing and source rules in feature 42.
- A small repeatable offline exercise using the demo's recording shape, runnable on a fresh checkout with installed backend dependencies.

## Out of scope

Networking, timers, HTTP routes, actual viewer tracking, database access, migrations, lease acquisition, UI changes, environment settings and deployment. The collector and feed adapters follow in 42b. Full playback and diagnostics come later.

## Build loop

Start from local `live`. Review the steps together, without checkpoint commits. Keep work local. With approval, complete this item into `live` only. Never merge it directly into `master`.

## Build steps

- [x] 1. Normalize the year and game code and define the seven known sources. **Done when** the backend builds, equivalent URL and feed identifiers yield the same key, seasons stay separate and malformed or unsupported values fail closed in a focused check.
- [x] 2. Implement a pure decision using explicit times, eligible fixture state, current demand and recent viewer activity. **Done when** offline checks show the exact source sets at opening, upgrade, downgrade, inactivity, cancellation, final and expiry boundaries, including one game crossing midnight and two independent games.
- [x] 3. Exercise those decisions against a small synthetic recording using the demo's event format. **Done when** the repeatable command below passes without a database, sibling checkout, network, wall clock or running app, and the backend builds. Confirm late entry can select the latest available observations without inventing missing data.

## Files / areas

- New focused TypeScript under `backend/src/live/`. Follow the backend's Node16/CommonJS settings.
- A focused offline check and small inline fixture under `backend/scripts/` using installed tsx and Node assertions. No new dependency or test framework.
- Reference the demo's `shared/model.ts`, `backend/src/recordings.ts`, `schedule.ts` and `live.ts`. Use `frontend/src/lib/seasonSlug.js`, `pagePaths.js` and `backend/src/db/season-games.ts` as identity references.

## Data / contracts

- Accept a four-digit site year or its E-prefixed form and a positive game number or digit string within the demo's four-digit range. Normalize to a key such as `E2026:131`. Reject invalid identities. Eligibility and current season come from trusted fixture context.
- Use UTC epoch milliseconds supplied by the caller. Ignore unknown start times and ineligible fixtures. Open at tip-off minus five minutes. A confirmed final stops collection ten minutes after first confirmation. Without a final, stop six hours after scheduled tip-off. Hard stops override grace.
- Per game, the highest active level wins immediately. A departed viewer's level expires 60 seconds after last demand ends. Repeated evaluations cannot extend grace. No sources when off, only `header` for scores, all seven for full coverage. Preserve source names `header`, `boxscore`, `playbyplay`, `points`, `evolution`, `comparison`, `shootinggraphic`.
- Use a recording with season, game and ordered events carrying time (`at`), endpoint, HTTP status and optional data or error. Keep raw payloads opaque here. Never carry observations across games or take observations from the future.

## Testing

Run `npm --prefix backend run build` and, from `backend`, `node --import tsx scripts/check-live-foundations.ts`. Cover missing or invalid inputs, grace boundaries, multi-viewer transitions, repeat evaluations, corrections, failed observations and late joins. There is no configured combined Verify or unit-test script. No browser behavior changes in this item.

### Verification evidence

- Passed the backend build, the offline command above and a separate strict TypeScript check of the script. The root `npm run build` passed for both apps.
- The synthetic fixture exercised game isolation, opening across midnight, multiple viewers, grace, final corrections, expiry and incomplete late joins. No server, live feed, database or browser was used.

## Notes for the AI

Keep the demo and real environment files untouched. Preview data and recorded events must never trigger collection. Keep the offline check independent of application startup. A later browser run requires local health confirmation.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4837,"specSha256":"a2484d4de7a5ee6c4063ba6e5318210025855adb7dfeade6b483e79df989dc91","branch":"refs/heads/feature/live-game-foundations","head":"0b85fddda82381c688ad87af3559d3a86df85658","baseRef":"refs/heads/live","baseCommit":"0b85fddda82381c688ad87af3559d3a86df85658","sourceTree":"7cd0cad7f6831f943977fe32fad013f48f9163d0","absentOptional":[]} -->
