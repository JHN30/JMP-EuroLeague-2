# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to merge while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-02 [P3] open - The readable-addresses redirect checks wait only the default 5 s and failed once on a cold run

**File:** frontend/e2e/readable-addresses.spec.js:25
**Found:** 2026-11-19 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** Each `toHaveURL` at lines 13 and 25 waits only the default 5 s for the canonical redirect. That redirect needs the page chunk and the entity's API answer first. In this review's first targeted run (4 specs, 4 workers, cold), `/2025/players/someone-else-003733` had not moved within 5000 ms and the test failed. It then passed 3 of 3 times with `--repeat-each=3`. A flaky new spec weakens the full-suite gate the spec relies on.
**Suggested fix:** Pass `{ timeout: 30_000 }` to these redirect waits, as other cold-load waits already do (for example detail-back-links.spec.js:42).
**Resolution:**

### F-03 [P3] open - Box-score and game-overview fixtures keep hyphenated person keys, so the asserted player links don't lead back to the fixture player

**File:** frontend/e2e/game-box-score.spec.js:58
**Found:** 2026-11-19 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The fixture keys `A-STARTER`, `A-DNP` and `A-LONG` contain a hyphen, which real keys never do (`[A-Z0-9]+`). So the expected links `/players/sam-starter-a-starter` (game-box-score.spec.js:58, game-overview.spec.js:160), `/players/sid-sitter-a-dnp` (game-box-score.spec.js:59) and `...-a-long` (game-box-score-layout.spec.js:116) read back as `STARTER`, `DNP` and `LONG`. Opening any of them would show "Player not found". The assertions pass but lock in links that are broken for these fixtures. progressive-disclosure.spec.js was already moved to the hyphen-free `PLAYER1` for this reason.
**Suggested fix:** Rename these fixture keys to hyphen-free forms (for example `ASTARTER`, `ADNP`, `ALONG`) and update the expected hrefs. Keep game-shooting specs that use the key consistent. No product change; no current requirement lost.
**Resolution:**

### F-10 [P2] open - Record caching bypasses the requested season's existence check

**File:** backend/src/response-cache.ts:72
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The middleware shares cache keys across allowed season codes before the route checks whether the season is loaded (`backend/src/routes/seasons.ts:249`). A warm cache can return a successful response for an allowed but unloaded season that would otherwise return 404. All 27 seasons were loaded in the local data reviewed.
**Suggested fix:** Validate season availability before sharing record payloads across season URLs, or keep the season in the response cache key.
**Resolution:**

### F-11 [P2] open - The historical acceptance script stops on a removed route

**File:** scripts/check-season-matrix.mjs:46
**Found:** 2026-12-02 by /audit (scope: full; lens: tests)
**Why it matters:** The script aborts on the first season because `/seasons/E2000/coverage` returns 404. Running an in-memory copy with that check omitted reached another stale assertion at line 81. The script expects 34 regular-season games per club for the cancelled 2019–20 season, even though all clubs finished at 28 and the API reports its status as `cancelled`.
**Suggested fix:** Align the script with the current coverage contract, use the season status to distinguish planned games from games at cancellation, and rerun all 27 seasons.
**Resolution:**

### F-14 [P2] open - Team Leaders hides failed data requests as missing coverage

**File:** frontend/src/leaders/teamData.js:141
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The combined loader reports only the team statistics query's errors. A failed advanced or standings request makes dependent metrics look unavailable and offers no retry, even when the selected phase supports those metrics.
**Suggested fix:** Preserve unaffected metrics and show a retryable error for the metrics whose source failed.
**Resolution:**

### F-15 [P3] open - Games silently selects the final round after a next-game lookup fails

**File:** frontend/src/games/FixturesPage.jsx:71
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The same fallback handles a healthy empty schedule and a failed next-game request. A transient failure during the season can send a user with no round selected to the last round without explanation.
**Suggested fix:** Keep explicitly selected rounds usable and offer a retry when the default round cannot be determined.
**Resolution:**

### F-16 [P3] open - A live URL with a subpath can probe the wrong health endpoint

**File:** backend/src/index.ts:46
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** Configuration accepts a URL with a path and no trailing slash. Relative URL resolution replaces that final path component when building the health URL. A healthy live app hosted in a subdirectory can therefore leave its visitors at the waiting screen until they use the manual link.
**Suggested fix:** Normalize the configured app path before resolving `api/health`, or validate that the live app URL is an origin if subpath deployments are unsupported.
**Resolution:**

### F-17 [P3] open - Traditional game records limit rows before removing NULL values

**File:** backend/src/db/season-records.ts:323
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The traditional player and team single-game detail queries order nullable metrics descending before limiting, so PostgreSQL can put missing values ahead of real records. JavaScript removes those rows after the limit and cannot recover displaced records. The checked local headline metrics matched the Record Book, which already filters nulls in SQL.
**Suggested fix:** Filter null metrics before limiting and include the final tie-break columns in the SQL order.
**Resolution:**

### F-18 [P3] open - Shared tab panels lack accessible names tied to their tabs

**File:** frontend/src/lib/TabStrip.jsx:103
**Found:** 2026-12-02 by /audit (scope: full; lens: quality)
**Why it matters:** The shared component moves focus to a `tabpanel` but does not give it an accessible name or reference the active tab. Screen-reader users can lose the context of the panel they just opened.
**Suggested fix:** Use panel-scoped tab IDs and label each shared panel from its active tab.
**Resolution:**

### F-23 [P3] open - Withdrawing consent in one tab leaves Google Analytics running in other open tabs

**File:** frontend/src/lib/analyticsConsent.js:88
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The consent state is read from `localStorage` once per page load and nothing listens for changes. A visitor who accepted, has a second tab open with gtag.js loaded, and clicks Reject in the first tab gets the cookies deleted and that tab reloaded, but the second tab keeps sending page views to Google on every in-app navigation and writes the `_ga` cookies back. The privacy page (PrivacyPage.jsx:82) says withdrawal "stops Google Analytics and deletes its cookies". It needs several open tabs, so P3.
**Suggested fix:** Add a `storage` event listener in the consent module: when `analytics-consent` changes away from "accepted" in another tab and GA is loaded here, set `ga-disable-<id>`, delete the cookies, and reload (or update the state so the banner shows the current answer). No current requirement lost.
**Resolution:**

### F-24 [P3] open - Answering the banner drops keyboard focus to the start of the document

**File:** frontend/src/lib/CookieBanner.jsx:20
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** Accept and Reject unmount the banner while the clicked button has focus, so focus falls back to `<body>`. A keyboard or screen-reader user who opened Cookie settings from the footer, or tabbed to the first-visit banner, then has to start again from the top of the page. The focused banner region also has `outline-none`, so a sighted keyboard user gets no visible cue where focus went when Cookie settings opens it.
**Suggested fix:** Remember the element that had focus when `openCookieSettings` ran and return focus to it on close (fall back to `#main-content` for the first-visit banner when focus was inside it). Show a focus outline on the region, or focus its first button instead. No current requirement lost.
**Resolution:**

### F-25 [P3] open - The privacy page's list of what the browser stores without consent leaves out session storage

**File:** frontend/src/PrivacyPage.jsx:101
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The section "What your browser stores without consent" names only the theme and the consent answer in local storage. The site also writes `chunk-reload-at` (frontend/src/main.jsx:29) and `motion-features-reload` (frontend/src/lib/LazyMotionFeatures.jsx:19) to session storage. Both are strictly necessary, so no consent is needed, but the section reads as a complete list and the user asked for wording that matches what the code does.
**Suggested fix:** Add one sentence, for example: "While a tab is open, the site also keeps a technical note in session storage so it can recover after an update; it is deleted when you close the tab." Wording is the user's decision.
**Resolution:**
