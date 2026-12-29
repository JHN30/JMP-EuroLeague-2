# Fix: Keep the latest valid live score

**Type:** Fix
**Status:** verified
**Branch:** fix/keep-the-latest-valid-live-score

## The problem

During ULK–PAN, requests for game 193 returned 503 after a successful score. The local database lacked live migration 0005, so saving full game data failed. During collector retries, new page loads lose access to known scores. Some cards also display “Awaiting update” during the first request.

## The fix

Restore the local schema using the existing migration with approval. Keep the latest validated score for eligible games during interruptions and replace it on fresh updates, including corrections. Show the scheduled matchup until a score exists. Preserve published results, game identity, freshness, collection limits and final-state handling. No production database changes.

## Build steps

- [x] Verify local storage and repair retry handling. Done when a confirmed score survives a temporary collector failure, invalid requests stay blocked and recovery delivers the next valid score.
- [x] Align live displays across pages. Done when a pending request shows the matchup or known score, with no “Awaiting update” flash or invented result.
- [x] Isolate Team and Postseason styles after navigation. Done when Home cards remain equal width and Standings qualification rows span the table after visiting those pages. Check time to the live dashboard and game stats on the same trip.
- [x] Fix the three follow-up findings. Done when visiting Games leaves Team times unchanged, Race fits narrow screens with an accessible positions table, and Overview keeps long team names readable at 320px.
- [x] Polish Overview game updates. Done when each game shows recognizable teams, an aligned score and clear live or last-known context, with touch and keyboard access at phone and desktop sizes.
- [x] Repair F-41. Keep a newer confirmed correction through failed writes, collector handoff and archive reads. Accept a later saved correction or overtime withdrawal without extending the collection window.
- [x] Repair F-42. When another game is active, return the latest revalidated final on every read without polling the finished game again.

## Verify

Test Home, Live, Games, Overview, Team details, Compare, Postseason and Game Detail against the local API. Exercise delayed, missing, corrected and final scores with deterministic tests, check mobile layouts, run live regression checks, lint and build.

## Verification evidence

- Applied the existing 0005 migration locally only. Confirmed the collector saved E2026 game 193 and served the full game and score summaries.
- Verified live scores in desktop and mobile Chromium, including all eight game views. Simulated 503, empty and corrected scores. Final-state coverage used fixtures.
- Build and live API, client, collector, foundation and storage checks passed. The storage script ran in offline mode. Browser checks covered 147 tests. One dashboard navigation timeout passed three consecutive isolated reruns.
- Frontend lint passed excluding the old .vite/postseason demo. Unfiltered lint reports 19 errors in that unrelated demo.
- Reproduced the Home and Standings layout collisions after visiting Team and Postseason. Confirmed equal Home card widths and full qualification rows at 1900 and 390 CSS pixels. All 70 focused layout and page tests passed along with the build and targeted lint.
- During the live game, key stats appeared in 1.34 seconds from Live, 0.21 seconds on return and 1.33 seconds on mobile. The prolonged wait did not recur.
- Verified both directions of Games and Team navigation, the Race page at 320–1440px with accessible round history, and two concurrent live Overview fixtures at 320px. All three new regression cases first failed and then passed. The follow-up browser run passed 143 of 144 cases, with the Postseason matchup timeout passing three isolated repetitions. Production build and targeted ESLint passed.
- Overview game cards passed desktop and mobile checks in both themes, keyboard and touch navigation, and three-digit overtime scores at 200% text. All 95 targeted tests, changed-file lint and the build passed. At 320px with doubled text, the separate season summary still extends past the viewport with Game Updates hidden.
- Simulated 5, 6 and 10 games in Overview. All 10 cards fit at 1366 × 768. At 390 × 844, six fit fully and scrolling loaded the remaining scores.
- Reproduced a closed Postseason dialog when opening another matchup immediately after Escape. Navigation now closes the dialog before another selection. Added a visibility assertion in frontend/e2e/live-fixtures.spec.js. All 90 browser tests passed after the fix.
- On the final product checkpoint d9d7734, `npm run build`, `node frontend/scripts/check-live-client.mjs` and the backend `tsx scripts/check-live-api.ts --built` passed. All 12 focused Playwright checks passed against the local database, including the matchup switch and Overview at 320px.
- F-41 reproduced in the offline backend `tsx scripts/check-live-storage.ts` test. With the repair, 84–82 survives failed writes, a later stats write, correction expiry and the six-hour archive boundary. A newer saved 83–82 result or a withdrawal to 84–84 in overtime wins. The build, live client, built live API checks and strict TypeScript check of the storage test passed. No PostgreSQL integration run for this repair.
- Independent review closed F-41 at 0deedaa. The offline F-42 regression with two sessions and two staggered games first returned the wrong 84–82 final. After the repair, all five mixed reads from minute 130 through 360 returned 83–82. Only the active game received new polls. The build, live client, built API checks, offline storage test and strict TypeScript checks of both backend scripts passed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":5827,"specSha256":"f335f7f5621e2bd1bab217618885e9a34d16ced3a3e8315e5b0b893c899293ff","branch":"refs/heads/fix/keep-the-latest-valid-live-score","head":"8f926bab39c4932511f4121dacae7a0233cc3b1b","baseRef":"refs/heads/live","baseCommit":"2a55880a2d93499f1b6995813034278b27dbbf70","sourceTree":"17ac1923c53e552a436459ccbd373cd17064bfad","absentOptional":[]} -->

## Findings

### keep-the-latest-valid-live-score/F-15 [P3] closed - Games silently selects the final round after a next-game lookup fails

**File:** frontend/src/games/FixturesPage.jsx:71
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The same fallback handles a healthy empty schedule and a failed next-game request. A transient failure during the season can send a user with no round selected to the last round without explanation.
**Suggested fix:** Keep explicitly selected rounds usable and offer a retry when the default round cannot be determined.
**Resolution:** Closed at 95ac90f. FixturesPage.jsx:55-60,119,249-253 now requires a successful lookup before falling back, offers retry on failure and leaves explicit rounds usable.

### keep-the-latest-valid-live-score/F-39 [P2] closed - Career tests use obsolete season addresses

**File:** frontend/e2e/player-career-layout.spec.js:11
**Found:** 2026-12-25 by /audit (scope: frontend/e2e, lens: tests)
**Why it matters:** Three cases use /2025-26/players/ and reach an unavailable season before checking career statistics. LIVE_READINESS.md records the same failures.
**Suggested fix:** Open the players under /2025/players/ and retain the checks for totals and stage selection.
**Resolution:** Updated both player addresses. All five career tests passed against the local database, including the three previously blocked cases. Closed at 95ac90f. The two /2025/ routes now match the year convention and the totals, regular-season and career assertions remain.

### keep-the-latest-valid-live-score/F-40 [P3] closed - Duplicate browser scenarios and unused fixtures

**File:** frontend/e2e/all-seasons.spec.js:54, frontend/e2e/support/layout.js:36, frontend/e2e/game-flow-layout.spec.js:9
**Found:** 2026-12-25 by /audit (scope: frontend/e2e, lens: tests)
**Why it matters:** Broad page sweeps repeat focused bracket and navigation checks. Unused swipe helpers and a scoring generator for an empty play log obscure which cases run.
**Suggested fix:** Keep the distinct format, accessibility and data checks in focused tests and remove unused setup and repeated visits.
**Resolution:** Removed redundant visits, cosmetic checks and unused fixture code. Kept the archive fallback, stage, navigation and pagination assertions in focused cases. The targeted Playwright runs covered 220 distinct tests and passed after correcting the error check for the 404 page. Closed at 95ac90f. The representative format and reload assertions remain, the archive fallback is checked against game 8, and the unused swipe and synthetic scoring setup is gone.

### keep-the-latest-valid-live-score/F-41 [P1] closed - An older stored final can replace a newer correction after a failed write

**File:** backend/src/live/storage/session.ts:135-139 and backend/src/live/hub.ts:180-181
**Found:** 2026-12-29 by /audit independent (scope: current, lenses: quality, security, performance, tests)
**Why it matters:** A failed save releases the lease. At the correction deadline, revalidation overwrites the latest in-memory Header with any stored row. After six hours the archive path also prefers any stored score. With the real LiveHub, LiveSession, collector and an in-memory pool, the first final at minute 120 was 85-82. A correction to 84-82 at minute 122 reached readers while game writes failed. Repeated reads held 84-82 through minute 129. With writes available again at minute 130, the API returned 85-82 marked done, and the observation time went back from 18:08 to 18:00 UTC. Minute 360 also returned 85-82. A new viewer sees the wrong result before warehouse publication.
**Suggested fix:** Compare Header observation or change timestamps before replacing a known score on lease revalidation and archive reads. Keep the newer score, phase and final deadline together. Still honor a newer correction or overtime withdrawal from another owner. Cover a failed correction save through minute ten and a later archive read using the existing in-memory storage fixture, without extending demand.
**Resolution:** Session handoff, reacquisition and archive reads now compare Header times. The offline check-live-storage.ts regression failed with 85–82 before the repair and now holds 84–82 at minutes 130, 360 and 361 without extra polls. A newer saved correction and a newer overtime withdrawal both take precedence. Closed at 0deedaa. The real hub and session in the offline storage test kept 84-82 through the deadline and both archive reads. A later stored Header or overtime withdrawal superseded the cached one. F-42 tracks a separate multi-game eviction problem also present before this repair.

### keep-the-latest-valid-live-score/F-42 [P1] closed - Another active game can hide a newer final after collector handoff

**File:** backend/src/live/storage/session.ts:84,145-175 and backend/src/live/hub.ts:216-232
**Found:** 2026-12-29 by /audit independent (scope: current, lenses: quality, security, performance, tests)
**Why it matters:** At the correction deadline the former owner restores the newer Header into recent and its old collector. If another game still needs polling, acquiring the lease replaces that collector and only active games are tracked. The hub cannot see the revalidated final, so it marks the older view done. In an offline replay with two real sessions, game 66 finished 85-82 at minute 120. Saves failed for 84-82 at minutes 122, 124 and 128. A second owner saved 83-82 at minute 129 and closed. Reading game 66 alone at minute 130 returned 83-82. Reading 66 and active game 67 together returned 84-82 marked done even though recent held 83-82. Further reads at minutes 131, 151 and 359 still returned 84-82. The archive returned 83-82 at minute 360.
**Suggested fix:** Let the hub read the revalidated state and its original final deadline when an expired game leaves the collector. Keep it out of the poll queue. Extend the in-memory storage regression with a second eligible game and two owners. Assert the newer correction in the mixed batch and subsequent reads with no further polls for game 66.
**Resolution:** LiveSession.snapshot returns the revalidated final for the same fixture when the active collector drops it. The offline two-owner regression failed before this repair and passed after it. Game 66 kept 83–82 and its original deadline at minutes 130, 131, 151, 359 and 360 while only game 67 was polled. Closed at 8f926ba. Rechecked session.ts:58-65,151-184, hub.ts:216 and the two-owner regression in check-live-storage.ts:184. A matching retained final remains readable after eviction from the active collector. All five mixed reads returned 83-82 with the original final time. Game 67 received five polls and game 66 received none after the handoff.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 8f926bab39c4932511f4121dacae7a0233cc3b1b
**Base commit:** 0b85fddda82381c688ad87af3559d3a86df85658
**Base ref:** refs/heads/master
**Spec hash:** f335f7f5621e2bd1bab217618885e9a34d16ced3a3e8315e5b0b893c899293ff
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-29T20:22:49.342Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-29T20:26:58.608Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git status --porcelain -uall`, `git rev-parse HEAD`, `git merge-base refs/heads/master HEAD`, `Get-FileHash blueprint/context/current-feature.md` and `git diff --check master...HEAD` passed against the request.
- Reviewed `git diff master...HEAD` and ran targeted source, caller, CSS, migration and test searches over the entire recorded range.
- Ran the installed tsx CLI with backend/scripts/check-live-foundations.ts, check-live-collector.ts, check-live-storage.ts (offline) and check-live-api.ts (source, loopback). All four passed.
- Ran frontend/scripts/check-live-client.mjs with Node and the installed frontend dependencies. Passed.
- Ran ESLint with the checked-out frontend configuration on src, e2e and playwright.config.js via the installed ESLint API. All 438 files passed.

## Evidence

- The master merge base, HEAD and tracked spec bytes match. Only the findings and review records differ. The full range includes the Live migration and cutover, schedule and report clients, analytics, page redesigns, shared styles, tests, plans, history and deployment documentation. Excluded the two review records from code scope, dependency trees, local data and generated outputs.
- Checked request eligibility, fixed upstream addresses, lease fencing, parameterized storage, bounded demand, retry and disconnect behavior, timestamp ordering, publication and page transitions against the active spec and project standards.
- F-42 closed. With two sessions and staggered fixtures, the retained 83-82 final and original deadline survived reads at minutes 130, 131, 151, 359 and 360. Only the active game received five further polls. F-41 also passed with the failed write, archive, newer saved correction and overtime withdrawal cases.
- Inspected the recorded build and browser evidence, including navigation, Overview at 320px and rapid matchup changes. The browser delta has one conditional skip at live-native.spec.js:610 when no current report exists. No new focused or placeholder tests found.

## Findings

- F-42 closed. F-41 remains closed. No new findings or open or fixed P0/P1 items.
- F-37 (P2) and F-38 (P3) remain open. Bound Evolution minutes before cleaning up the two unused helpers.

## Remaining risk

- The isolated checkout used existing dependencies from the parent workspace. Product builds, the compiled API check, typecheck and Playwright were not rerun here. The active spec records earlier results, including unrelated demo lint errors and summary overflow at doubled text.
- Storage checks used the in-memory fixture. No scratch PostgreSQL integration, deployment, public streaming, external dependency scan or real upstream checks were run.
