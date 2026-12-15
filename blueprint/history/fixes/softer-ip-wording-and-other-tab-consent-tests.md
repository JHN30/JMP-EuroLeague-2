# Fix: Softer IP wording and other-tab consent tests

**Type:** Fix
**Status:** verified
**Branch:** fix/softer-ip-wording-and-other-tab-consent-tests
**Fixes:** F-26

## The problem

- **IP wording.** The privacy page's "Nothing else" section (`frontend/src/PrivacyPage.jsx`) says the site "doesn't store" visitors' IP addresses. That's true for the app code. But the hosting platform behind Cloudflare also receives the address, and its own logs may keep it for a while, so the promise is stronger than the site can guarantee.
- **F-26.** In `frontend/src/lib/analyticsConsent.js`, the other-tab listener has three branches, and `frontend/e2e/consent.spec.js` tests only one: a Reject in another tab while GA is loaded. Two are untested:
  - **Accept in another tab.** This loads Google Analytics in a tab where the visitor clicked nothing. A regression that loaded GA on any storage change would go unnoticed.
  - **Answer removed.** The banner should reopen without a reload, and no test checks it.

## The fix

- Replace "This site doesn't store it or use it to follow you." with "We don't use it to identify or follow you." Everything else on the page stays as it is, including "Google keeps the data for 2 months". That line is true once the user sets GA's user-data retention to 2 months; event data is already at 2 months.
- Add two browser tests to `consent.spec.js`, with no product code change. Each opens two tabs on a first visit.
  1. **Accept:** Accept in tab A. Tab B's banner closes, and tab B requests the Google tag exactly once.
  2. **Reject, then removed answer, without GA loaded:** Reject in tab A, and tab B's banner closes. Then remove the stored answer in tab A, and tab B shows the banner again. Tab B never reloads and never loads GA.

  A removed answer in a tab where GA is loaded still disables GA and reloads, as the previous fix specified. Only a tab without GA updates in place.
- Make two existing focus tests wait for their page, because repeated parallel runs showed them racing with it:
  - **Cookie settings test:** the Standings tab panel takes focus when its rows arrive, so the test now waits for the rows first.
  - **Keyboard focus test:** it now runs on `/privacy` and waits for its heading, since the lazy-loaded page has no `#main-content` until then.

  These are test changes only, with no product change.

## Build steps

- [x] **Wording and test.** Done when `/privacy` shows the new sentence, and the two new tests pass along with the rest of `consent.spec.js`.

## Verify

- `npm run build`, `cd frontend && npm run lint` and `git diff --check` pass.
- With `/api/health` reporting `"target":"local"`, run `npx playwright test consent.spec.js smoke.spec.js` from `frontend`.
- Result (2026-12-15): root `npm run build`, frontend lint and `git diff --check` passed. With `/api/health` at `target: local`, `consent.spec.js` and `smoke.spec.js` passed (12 tests). Repeated under 4 parallel workers, the consent spec passed 160 of 160 in four runs of 40, after the two timing repairs. The user set GA user-data retention to 2 months.
- Manual check: read the "Nothing else" section on `/privacy`.
- Before pushing (user, in GA admin > Data collection and modification > Data retention): set user data ("Подаци корисника") to 2 months, so the page's "2 months" statement is true. Event data is already at 2 months.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3380,"specSha256":"52caab9e3e15b3bdaefaaef1ebab58668c463412a7fe7e9dc2a62a47a962cbdc","branch":"refs/heads/fix/softer-ip-wording-and-other-tab-consent-tests","head":"b503555c623884d8d3c9262985ad7b502b52bfc6","baseRef":"refs/heads/master","baseCommit":"50487889fefcdee3cc608b589bcc259345538ecc","sourceTree":"c34461aa21715a3812e533e1505c8c70ae227c90","absentOptional":[]} -->

## Findings

### softer-ip-wording-and-other-tab-consent-tests/F-26 [P3] closed - The other-tab Accept and cleared-answer branches of the storage listener have no browser test

**File:** frontend/src/lib/analyticsConsent.js:94
**Found:** 2026-12-15 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** `applyOtherTabAnswer` has three branches, and consent.spec.js covers only Reject while GA is loaded. The Accept branch loads Google Analytics in a tab where the visitor clicked nothing, relying on `readStoredChoice` to accept only a valid, unexpired stored answer. A regression there, such as loading on any key change or on an expired answer, would load GA without valid consent, and no test would catch it. The branch where the stored answer is removed, which should reopen the banner without a reload, is also untested.
**Suggested fix:** Add one case to consent.spec.js: open two tabs on a first visit, Accept in tab A, and expect tab B's banner to close and exactly one tag request in tab B. Optionally remove the key in tab A with `page.evaluate` and expect tab B to show the banner again without reloading. No product change; no current requirement lost.
**Resolution:** Independent review on 2026-12-15 confirmed both new two-tab cases pass. Accept requests one tag in the second tab. Reject followed by removal restores its banner with the same window marker and zero tag requests.


## Independent review

# Independent Review

**Status:** passed
**Target commit:** b503555c623884d8d3c9262985ad7b502b52bfc6
**Base commit:** 50487889fefcdee3cc608b589bcc259345538ecc
**Base ref:** refs/heads/master
**Spec hash:** 52caab9e3e15b3bdaefaaef1ebab58668c463412a7fe7e9dc2a62a47a962cbdc
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-15T16:38:18.1372439Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-15T16:39:43.842Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- git diff --check master...HEAD passed.
- Frontend npm run lint passed.
- Frontend npx playwright test consent.spec.js smoke.spec.js passed all 12 tests in Chromium after /api/health returned local.

## Evidence

- Verified HEAD, master merge base, exact spec digest and evidence-only working tree. Reviewed the full spec, PrivacyPage.jsx and consent.spec.js delta against analyticsConsent.js and Playwright configuration.
- Privacy wording matches the spec. Both focus tests and both new storage scenarios passed with intercepted analytics requests. No consent runtime changes or skipped tests.

## Findings

- F-26 closed. No new findings.

## Remaining risk

- Browser evidence covers Chromium with a stubbed tag. External retention settings were outside this review. The verified spec records the build result. No dedicated security or performance command was available.
