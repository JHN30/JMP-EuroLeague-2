# Fix: Footer, cookie consent and privacy page

**Type:** Fix
**Status:** verified
**Branch:** fix/footer-cookie-consent-and-privacy-page

## The problem

`frontend/index.html` loads the Google Analytics tag (`G-Q1XY6JTPWF`) on every visit before the visitor has agreed to anything. GA sets non-essential cookies (`_ga`, `_ga_Q1XY6JTPWF`), so under EU/UK rules (ePrivacy Directive, GDPR) it needs prior opt-in consent. Most of a EuroLeague audience is in the EU. The site also has no footer, no privacy notice, no way to withdraw consent, and no statement that it is independent of Euroleague Basketball.

## The fix

Decided in the 2026-12-10 planning session:

- **GA only after Accept.** Remove the inline tag from `index.html`. A small consent module in `frontend/src/lib/` keeps the visitor's choice in `localStorage` (choice and date) and injects `gtag.js` only when the stored choice is "accepted". Reject, no answer, or unavailable storage means GA never loads. A stored choice expires after 12 months, and then the banner asks again. Keep the GA ID as one constant in that module: it's public, so it needs no env setting. No Consent Mode, no geo detection. Every visitor sees the same banner.
- **Bottom-bar banner** on every route while no valid choice is stored. One short sentence, a Privacy link, and **Reject** and **Accept** buttons with the same size and style. No close button and no pre-selected choice. It doesn't block the page, doesn't take focus, is keyboard reachable, works in both themes, stays clear of the phone safe-area inset, and wraps cleanly at 320px.
- **Withdrawing consent.** "Cookie settings" in the footer reopens the banner. Switching from accepted to rejected stores the new choice, disables GA (`ga-disable-<id>`), deletes the `_ga` cookies on the host and on the parent domain, and reloads so the loaded script is gone.
- **Footer** (new shared component) after `<main>` in `SeasonLayout`, and on the 404 and privacy pages. It holds: "© 2026 JMP EuroLeague"; a disclaimer that this is an independent fan site, not affiliated with or endorsed by Euroleague Basketball, and that club names and logos belong to their owners; and links to Privacy, Cookie settings (a button) and `contact@jmpeuroleague.com` (`mailto:`). Use theme tokens, and give it a compact, stacked layout on phones.
- **`/privacy` page.** It needs a top-level route declared before `/:seasonCode`, so the address isn't treated as a season and redirected. The page is lazy-loaded with a minimal header (logo link to `/`), and its title comes from `useDocumentTitle`. The text is plain English, and the user reviews the wording before `/complete`. It covers:
  - who runs the site and the contact address;
  - no accounts, no ads, no data sold;
  - Google Analytics: only with consent, what it collects (pages viewed, referrer, device and browser, approximate location), its cookies and how long they last, Google as processor with a link to Google's privacy policy, and EU-US Data Privacy Framework transfers;
  - hosting and Cloudflare handling IP addresses for delivery and security;
  - what the browser stores without consent (theme preference, consent choice);
  - the visitor's rights, including withdrawal via Cookie settings and complaint to a supervisory authority;
  - a "Last updated" date.
- **Tests stay unaffected.** `playwright.config.js` sets a default `storageState` with a stored "rejected" choice for `http://localhost:5173`, so the banner never covers what existing specs click and tests never contact Google. The new consent spec overrides it with empty storage.

Must not break: the theme bootstrap script in `index.html`, the chunk-reload guard, routing and season redirects, the 404 page, and existing layouts at 320px.

**Contact address:** `contact@jmpeuroleague.com` is a placeholder until Cloudflare Email Routing is set up. It must work before this is pushed.

## Build steps

- [x] **Consent and GA gating.** Add the consent module and banner, remove the tag from `index.html`, and set the Playwright default storage. Done when, on a fresh visit:
  - the banner shows and no request goes to `googletagmanager.com`;
  - Accept loads `gtag.js` once and the choice survives a reload;
  - Reject never loads it;
  - a choice older than 12 months brings the banner back.
- [x] **Footer and privacy page.** Add the footer to the season layout, the 404 page and the new `/privacy` page, plus the Cookie settings reopen and withdrawal flow. Done when:
  - the footer shows on a season page, the 404 page and `/privacy`;
  - `/privacy` stays at `/privacy`;
  - Cookie settings reopens the banner, and Reject after Accept removes the `_ga` cookies and leaves GA unloaded after the reload;
  - the layout holds at 320px in both themes.
- [x] **Browser coverage.** Add `frontend/e2e/consent.spec.js` with Google requests intercepted and aborted. Done when it covers: no GA before a choice, Reject, Accept, the stored choice after reload, Cookie settings reopening the banner, and `/privacy` rendering with the footer. It passes along with `smoke.spec.js`, `urls-and-titles.spec.js`, `phone-menu.spec.js` and `responsive.spec.js`.

- [x] **Repair review findings F-19 to F-22.** Done when:
  - Reject deletes leftover `_ga` cookies even when GA didn't load in that page view, and a page load without a valid "accepted" answer clears them too (F-19);
  - the privacy page's "Hosting and delivery" section says club logos and player photos load from the image servers used by the EuroLeague data feed, which see the visitor's IP address (F-20);
  - opening the banner from Cookie settings moves focus to it, while the first-visit banner still takes no focus (F-21);
  - the expiry spec asserts that an expired "accepted" answer keeps GA unloaded (F-22), and a new case seeds `_ga` cookies with no stored answer and expects them gone after Reject (F-19).

## Verify

- `npm run build`, `cd frontend && npm run lint`, and `git diff --check` pass.
- With `/api/health` reporting `"target":"local"`, run `npx playwright test consent.spec.js smoke.spec.js urls-and-titles.spec.js phone-menu.spec.js responsive.spec.js` from `frontend`.
- Manual, in a private window with DevTools open:
  - Open `/`. The banner shows, and the Network tab has no `googletagmanager` request and Application > Cookies has no `_ga` cookie.
  - Click Accept. `gtag/js` loads and `_ga` cookies appear. Navigate to another page and confirm GA's Realtime view registers page views (GA4's history-based page tracking).
  - Footer > Cookie settings > Reject. The page reloads, the `_ga` cookies are gone, and no GA request is made.
  - Open `/privacy` from the footer and read the text. Check the footer and banner at 320px in both themes.
- Result (2026-12-10): root `npm run build`, frontend lint and `git diff --check` passed. With `/api/health` at `target: local`, the 36 tests in the five specs above passed. Screenshots at 320px and 1280px in both themes showed the banner, footer and privacy page with no sideways overflow, and the banner never covering the footer.
- Repair of F-19 to F-22 (2026-12-10): root `npm run build`, frontend lint and `git diff --check` passed. With `/api/health` at `target: local`, the same five specs, now 37 tests including the new leftover-cookie case, passed.
- Before pushing (user, in the GA admin): confirm the data-retention period the privacy page states, and that Google signals is off.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":7424,"specSha256":"93100fe21c1a2a939762938456007222f96a784c17395b6971e42f448066a7ba","branch":"refs/heads/fix/footer-cookie-consent-and-privacy-page","head":"cf33cb8ca939613c9e599458a5d1ceceb7ed5c57","baseRef":"refs/heads/master","baseCommit":"6024848c2b3658f2ce2345442edc0ab887ea964c","sourceTree":"b79386db1262426de2336eb062dbb3b92f00f402","absentOptional":[]} -->

## Findings

### footer-cookie-consent-and-privacy-page/F-19 [P2] closed - Reject leaves existing `_ga` cookies in place when GA was not loaded in the current page view

**File:** frontend/src/lib/analyticsConsent.js:87
**Found:** 2026-12-10 by /audit independent (scope: current; lens: security)
**Why it matters:** `rejectAnalytics` deletes the GA cookies only when `analyticsLoaded` is true. Three reachable paths leave them behind: a visitor whose "accepted" answer expired after 12 months (their `_ga` cookies last up to 2 years) and who now clicks Reject; a visitor without working storage who accepted on an earlier page load; and every returning visitor who still carries the `_ga` cookies the old unconditional tag in `index.html` set without consent. The privacy page says withdrawing consent "deletes its cookies from your browser", which is not true on these paths. The cookies are inert while gtag.js never loads, so nothing reaches Google, which keeps this below P1.
**Suggested fix:** Call `deleteAnalyticsCookies()` in `rejectAnalytics` whether or not GA loaded (keep the `ga-disable` flag and reload only for the loaded case). Optionally also clear leftover `_ga` cookies at startup whenever the stored choice is not "accepted", which removes the pre-fix cookies too. Add a consent spec case: seed `_ga` cookies with no stored answer, click Reject, and expect them gone.
**Resolution:** Closed 2026-12-10 by /audit independent re-review of cf33cb8. `rejectAnalytics` now calls `deleteAnalyticsCookies()` (frontend/src/lib/analyticsConsent.js:91) before the `analyticsLoaded` check at line 92, and `applyStoredConsent` (lines 77-80, called from main.jsx on every load) clears `_ga*` cookies on the host and each parent domain whenever there is no valid "accepted" answer, which covers expired acceptances and the cookies the old tag set. consent.spec.js:84 seeds `_ga` and `_ga_Q1XY6JTPWF` with no answer, expects them gone after load and again after Reject; it passed in this review's run. No new defect in the repair (the cross-tab case is tracked separately as F-23).

### footer-cookie-consent-and-privacy-page/F-20 [P2] closed - The privacy page does not mention the third-party image hosts that receive every visitor's IP address

**File:** frontend/src/PrivacyPage.jsx:86
**Found:** 2026-12-10 by /audit independent (scope: current; lens: security)
**Why it matters:** Club crests and player portraits are loaded straight from external CDNs (`media-cdn.cortextech.io`, `media-cdn.incrowdsports.com`, see `frontend/src/lib/imageSize.js:3`), and possibly from other hosts in the feed data. Every page view therefore sends the visitor's IP address, user agent and the site's origin (Referrer-Policy `strict-origin-when-cross-origin`) to those third parties without consent. The "Hosting and delivery" section names only "the servers that deliver this site" and Cloudflare, so the notice leaves out real recipients of personal data. The spec's list of topics did not include this either, so the wording needs the user's decision.
**Suggested fix:** Add one or two sentences to "Hosting and delivery" saying that club logos and player photos are loaded from the image servers of the official EuroLeague data feed, which see the visitor's IP address like any web server. Proxying or self-hosting the images is the alternative if the user prefers not to disclose a third party; that is a larger change and a separate decision.
**Resolution:** Closed 2026-12-10 by /audit independent re-review of cf33cb8. "Hosting and delivery" now has a second paragraph (frontend/src/PrivacyPage.jsx:92-96) saying club logos and player photos load from the image servers used by the EuroLeague data feed, naming `media-cdn.cortextech.io` and `media-cdn.incrowdsports.com`, and that they see the visitor's IP address and browser. This matches the spec's repair step. Image URLs come from feed data, so a host outside those two could not be ruled out without the database; listed as remaining risk in the receipt.

### footer-cookie-consent-and-privacy-page/F-21 [P3] closed - Reopening the banner from Cookie settings is not announced and does not move focus

**File:** frontend/src/lib/CookieBanner.jsx:15
**Found:** 2026-12-10 by /audit independent (scope: current; lens: quality)
**Why it matters:** "Cookie settings" (footer and the inline button on `/privacy`) only flips `bannerOpen`. The banner renders at the very end of the document with no live region and no focus change, so a screen-reader user hears nothing after activating the button, and a keyboard user on `/privacy` must tab through the rest of the article and the footer to reach it. Not taking focus is right for the first-visit banner (spec), but an explicit user request to open settings is a case where moving focus is expected.
**Suggested fix:** When the banner opens from `openCookieSettings`, move focus to the banner (for example `tabIndex={-1}` on the section and focus it in an effect keyed on a "reopened" flag); keep the first-visit banner focus-free as the spec requires.
**Resolution:** Closed 2026-12-10 by /audit independent re-review of cf33cb8. `openCookieSettings` sets `reopened: true` (frontend/src/lib/analyticsConsent.js:99), Accept and Reject reset it, and CookieBanner.jsx:16-18 focuses the `tabIndex={-1}` region only when `bannerOpen && reopened`, so the first-visit banner still takes no focus. consent.spec.js:59 asserts the reopened banner is focused and line 80 asserts the first-visit banner is not; both passed in this review's run. Focus handling when the banner closes is a separate issue, tracked as F-24.

### footer-cookie-consent-and-privacy-page/F-22 [P3] closed - The expiry spec does not check that an expired "accepted" answer keeps GA unloaded

**File:** frontend/e2e/consent.spec.js:71
**Found:** 2026-12-10 by /audit independent (scope: current; lens: tests)
**Why it matters:** The test seeds a 400-day-old "accepted" answer and only asserts the banner returns. It discards the request list from `trackAnalytics`, so a regression that loaded gtag.js for an expired acceptance (the case that matters for consent) would still pass.
**Suggested fix:** Keep the returned list and add `expect(analytics).toHaveLength(0)` after the banner is visible.
**Resolution:** Closed 2026-12-10 by /audit independent re-review of cf33cb8. The expiry test now keeps the list from `trackAnalytics` and asserts `expect(analytics).toHaveLength(0)` after the banner is visible (frontend/e2e/consent.spec.js:72 and 81). It passed in this review's run.

## Independent review

**Status:** passed
**Target commit:** cf33cb8ca939613c9e599458a5d1ceceb7ed5c57
**Base commit:** 6024848c2b3658f2ce2345442edc0ab887ea964c
**Base ref:** master
**Spec hash:** 93100fe21c1a2a939762938456007222f96a784c17395b6971e42f448066a7ba
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-10T18:08:57.213Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-10T18:11:22Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `6024848c2b3658f2ce2345442edc0ab887ea964c..cf33cb8ca939613c9e599458a5d1ceceb7ed5c57` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `git rev-parse HEAD`, `git merge-base master HEAD`, `sha256sum blueprint/context/current-feature.md`, `git status --porcelain --untracked-files=all`: pass (target, base and spec hash match; only review.md and findings.md differ)
- `npm run build` (root): pass
- `cd frontend && npm run lint`: pass
- `git diff --check 6024848..cf33cb8`: pass
- `curl http://localhost:3000/api/health` (backend dev server started for this review): pass, `"target":"local"`
- `cd frontend && npx playwright test consent.spec.js smoke.spec.js urls-and-titles.spec.js`: pass, 12 of 12

### Evidence

- `frontend/index.html` no longer carries the Google tag; the only GA loader is `loadAnalytics` in `frontend/src/lib/analyticsConsent.js:29-43`, reached only from `applyStoredConsent` with a valid "accepted" answer under 12 months old, or from Accept. No CSP or other script source of Google exists in frontend or backend.
- Reject and every page load without a valid acceptance delete `_ga*` cookies on the host and each parent domain (analyticsConsent.js:46-57, 77-80, 88-96); a loaded tag is disabled with `ga-disable-G-Q1XY6JTPWF` and the page reloads.
- Expiry: `readStoredChoice` rejects answers that are malformed, future-dated or 365 days old or more (analyticsConsent.js:9-17).
- Banner focus: only the Cookie settings path focuses the banner (CookieBanner.jsx:16-18); asserted in consent.spec.js:59 and :80.
- `/privacy` is a static route declared before `/:seasonCode` in App.jsx and is served `index.html` by the backend fallback (backend/src/index.ts:96-109); consent.spec.js:105 confirms the address stays `/privacy` with title "Privacy | JMP EuroLeague".
- Privacy text checked against the code: consent-only GA, cookie names, 12-month answer, theme in local storage, image hosts; gaps recorded as F-23 and F-25.
- F-19, F-20, F-21 and F-22 re-examined at cf33cb8 and closed with evidence in the ledger.

### Findings

- F-19 [P2] closed, F-20 [P2] closed, F-21 [P3] closed, F-22 [P3] closed
- F-23 [P3] open - Withdrawing consent in one tab leaves Google Analytics running in other open tabs
- F-24 [P3] open - Answering the banner drops keyboard focus to the start of the document
- F-25 [P3] open - The privacy page's list of what the browser stores without consent leaves out session storage
- No P0 or P1 finding is open or fixed.

### Remaining risk

- Browser specs `phone-menu.spec.js` and `responsive.spec.js` from the spec's Verify list were not rerun in this review; layout at 320px in both themes was not inspected.
- Deleting GA cookies on the parent domain (`.jmpeuroleague.com`) is only exercised in production; tests run on `localhost`, which has no parent domain.
- Image URLs come from feed data; hosts other than the two named on the privacy page could not be ruled out without querying the database.
- The privacy page's 2-month GA retention and Google signals setting depend on GA admin settings the user must confirm; the `contact@jmpeuroleague.com` address must work before push (both noted in the spec).
- Manual GA Realtime check after Accept (spec Verify) was not performed; the specs stub gtag.js.
