# Fix: Consent follow-ups and a plain-language privacy page

**Type:** Fix
**Status:** verified
**Branch:** fix/consent-follow-ups-and-a-plain-language-privacy-page
**Fixes:** F-23, F-24, F-25

## The problem

Three gaps were left open by the independent review of the cookie-consent fix (archive `blueprint/history/fixes/footer-cookie-consent-and-privacy-page.md`):

- **F-23:** `frontend/src/lib/analyticsConsent.js` reads the stored answer once per page load. If a visitor accepted and has two tabs open, rejecting in one tab leaves Google Analytics running in the other. That tab keeps sending page views and writes the `_ga` cookies back. The privacy page says withdrawing consent stops GA.
- **F-24:** Accept and Reject unmount the banner while the clicked button has focus, so keyboard focus falls back to `<body>`. A keyboard user who opened Cookie settings then has to start again from the top of the page. The reopened banner also has `outline-none`, so it gives no visible sign that focus moved there.
- **F-25:** The privacy page's "What your browser stores without consent" section reads as a complete technical list, but leaves out two session-storage notes the site writes.

The user also wants the privacy page much simpler (2026-12-15): not technical, saying what the site collects, which is only Google Analytics, and little else. The current page (`frontend/src/PrivacyPage.jsx`) lists cookie names, how IP addresses are handled, the processing company, the transfer framework, the legal basis, every image host and every browser-storage key.

## The fix

- **Other tabs (F-23).** The consent module listens for the browser's `storage` event on `analytics-consent`, which fires only in other tabs, and applies the new answer:
  - **Rejected, or the answer was removed, while GA is loaded here:** disable GA, delete the cookies and reload, as Reject does in its own tab.
  - **Accepted in another tab:** load GA here and close this tab's banner.
  - **Any other change:** update this tab's state, so the banner closes, or reopens when the answer was cleared.
- **Focus (F-24).**
  - **Opened from Cookie settings:** answering returns focus to the element that had focus when Cookie settings was used, if it's still on the page.
  - **First-visit banner:** when focus was inside it, answering moves focus to `#main-content` when the page has one, and otherwise leaves it alone.
  - **Outline:** replace `outline-none` with a `focus-visible` outline in the theme's primary colour.
  - **Unchanged:** the first-visit banner still never takes focus when it appears.
- **Plain-language privacy page (F-25 and the user's request).** Rewrite the text in `PrivacyPage.jsx` as five short sections in everyday words. Keep the layout, the route, the title and the footer as they are.
  1. **The short version.** No accounts, no ads, nothing sold. The only thing the site collects is Google Analytics data, and only if you click Accept.
  2. **What Google Analytics collects.**
     - **What:** which pages you visit, how you found the site, your device and browser type, and your rough location (country and city).
     - **Why:** to see which pages people use.
     - **For how long:** its cookies last up to 2 years, and Google keeps the data for 2 months. The user confirms the 2-month figure in GA admin.
     - **Who runs it:** Google, which may process the data in the United States. Link to Google's privacy policy.
  3. **Your choice.** Accept or Reject on the banner. Change it any time with Cookie settings at the bottom of every page. Rejecting stops Google Analytics and deletes its cookies.
  4. **Nothing else.** Two plain sentences:
     - Like any website, this site is delivered through a hosting service (Cloudflare), and club logos and player photos come from the image servers of the EuroLeague data feed, so these see your IP address when your browser loads a page or picture; this site doesn't store it or use it to follow you.
     - Your browser also remembers your theme and your cookie choice on your device.

     This keeps the F-20 disclosure without technical host names, and replaces the storage list (F-25).
  5. **Questions.** Write to the contact address to ask what data exists about you or to have it deleted, or contact your country's data protection authority.

  Drop the cookie names, the IP-discarding detail, the "Google Ireland" processor wording, the Data Privacy Framework name, the legal-basis wording, the image host names and the storage keys. Keep the "Last updated" date, set to the day this is built.

No new dependency or configuration. The first-visit behaviour, the 12-month expiry and the cookie deletion stay as they are.

## Build steps

- [x] **Sync other tabs and restore focus.** Done when:
  - with two tabs open after Accept, Reject in one tab makes the other reload without GA;
  - after opening Cookie settings with the keyboard and answering, focus is back on the Cookie settings button;
  - answering the first-visit banner from the keyboard moves focus to the main content;
  - the reopened banner shows a focus outline only for keyboard use.
- [x] **Rewrite the privacy page in plain language.** Done when `/privacy` has the five sections above. It names Google Analytics as the only thing collected, mentions Cloudflare and the image servers seeing IP addresses in plain words, has no cookie names, storage keys or host names, and still loads at `/privacy` with its footer. The user reviews the wording.
- [x] **Browser coverage.** Extend `frontend/e2e/consent.spec.js` with three cases: another tab's Reject reloading a tab that has GA loaded; focus returning to Cookie settings; and focus moving to the main content after the first-visit banner is answered from the keyboard. Done when the whole consent spec passes along with `smoke.spec.js` and `responsive.spec.js`.

## Verify

- `npm run build`, `cd frontend && npm run lint` and `git diff --check` pass.
- With `/api/health` reporting `"target":"local"`, run `npx playwright test consent.spec.js smoke.spec.js responsive.spec.js` from `frontend`.
- Result (2026-12-15): root `npm run build`, frontend lint and `git diff --check` passed. With `/api/health` at `target: local`, `consent.spec.js`, `smoke.spec.js` and `responsive.spec.js` passed (34 tests), and the consent spec passed 24 of 24 when repeated three times. A browser check measured no banner outline after a mouse click and a solid 2px outline after keyboard use.
- Manual check:
  1. Open the site in two tabs and Accept. In tab A, use Footer > Cookie settings > Reject.
  2. Tab B reloads, and its Network tab shows no new `googletagmanager` request.
  3. Tab to Cookie settings, press Enter, and answer from the keyboard. Focus returns to the Cookie settings button.
  4. Read `/privacy` and confirm it's short and plain.
- Before pushing (user, in GA admin), check two settings, since the privacy page states both:
  - Admin > Data collection and modification > Data retention shows 2 months.
  - Admin > Data collection and modification > Data collection shows Google signals off.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":7081,"specSha256":"3537b9f2fd049aa012c8a084268378afe4c6a240f16ea1d31951458d0e26d6ad","branch":"refs/heads/fix/consent-follow-ups-and-a-plain-language-privacy-page","head":"125cb6b62834435e9917680838509c25da55d878","baseRef":"refs/heads/master","baseCommit":"7bf0cd3666d35b967024d0cecd203cbe9c7975c6","sourceTree":"beb3da5b7f2ba176eff84ad28c1bd06dba38e32e","absentOptional":[]} -->

## Findings

### consent-follow-ups-and-a-plain-language-privacy-page/F-23 [P3] closed - Withdrawing consent in one tab leaves Google Analytics running in other open tabs

**File:** frontend/src/lib/analyticsConsent.js:88
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The consent state is read from `localStorage` once per page load and nothing listens for changes. A visitor who accepted, has a second tab open with gtag.js loaded, and clicks Reject in the first tab gets the cookies deleted and that tab reloaded, but the second tab keeps sending page views to Google on every in-app navigation and writes the `_ga` cookies back. The privacy page (PrivacyPage.jsx:82) says withdrawal "stops Google Analytics and deletes its cookies". It needs several open tabs, so P3.
**Suggested fix:** Add a `storage` event listener in the consent module: when `analytics-consent` changes away from "accepted" in another tab and GA is loaded here, set `ga-disable-<id>`, delete the cookies, and reload (or update the state so the banner shows the current answer). No current requirement lost.
**Resolution:** Closed 2026-12-15 by /audit independent (target 125cb6b). `applyStoredConsent` registers a `storage` listener (analyticsConsent.js:80). `applyOtherTabAnswer` (lines 91-102) ignores every key except `analytics-consent` and the null clear-all key, re-reads the stored answer through `readStoredChoice` (valid choice, under 12 months old), loads GA only for a valid stored acceptance, and otherwise deletes the GA cookies and, when gtag.js is loaded, sets `ga-disable-<id>` and reloads. Neither the reload nor startup writes `analytics-consent`, so one tab cannot set off another again and there is no reload loop. New consent.spec.js:71 (Reject in tab A reloads tab B with no new tag request) passed.

### consent-follow-ups-and-a-plain-language-privacy-page/F-24 [P3] closed - Answering the banner drops keyboard focus to the start of the document

**File:** frontend/src/lib/CookieBanner.jsx:20
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** Accept and Reject unmount the banner while the clicked button has focus, so focus falls back to `<body>`. A keyboard or screen-reader user who opened Cookie settings from the footer, or tabbed to the first-visit banner, then has to start again from the top of the page. The focused banner region also has `outline-none`, so a sighted keyboard user gets no visible cue where focus went when Cookie settings opens it.
**Suggested fix:** Remember the element that had focus when `openCookieSettings` ran and return focus to it on close (fall back to `#main-content` for the first-visit banner when focus was inside it). Show a focus outline on the region, or focus its first button instead. No current requirement lost.
**Resolution:** Closed 2026-12-15 by /audit independent (target 125cb6b). CookieBanner.jsx:19-24 records the previously focused element only while focus is outside the banner, so the second StrictMode effect run (main.jsx renders in StrictMode) cannot overwrite it with the banner itself. `answer` (lines 29-36) returns focus to that element when it is still connected, otherwise to `#main-content` when focus was inside the banner; PrivacyPage.jsx:26 now gives its `<main>` `tabIndex={-1}`, matching SeasonLayout.jsx:205. The region uses `focus-visible:outline-2 outline-solid outline-primary` over `outline-none`, and the built CSS contains the `:focus-visible` rules. New consent.spec.js:92 (first-visit banner to `#main-content`, and Cookie settings round trip back to the button, both by keyboard) passed against the StrictMode dev server.

### consent-follow-ups-and-a-plain-language-privacy-page/F-25 [P3] closed - The privacy page's list of what the browser stores without consent leaves out session storage

**File:** frontend/src/PrivacyPage.jsx:101
**Found:** 2026-12-10 by /audit independent (scope: current; lenses: quality, security, performance, tests)
**Why it matters:** The section "What your browser stores without consent" names only the theme and the consent answer in local storage. The site also writes `chunk-reload-at` (frontend/src/main.jsx:29) and `motion-features-reload` (frontend/src/lib/LazyMotionFeatures.jsx:19) to session storage. Both are strictly necessary, so no consent is needed, but the section reads as a complete list and the user asked for wording that matches what the code does.
**Suggested fix:** Add one sentence, for example: "While a tab is open, the site also keeps a technical note in session storage so it can recover after an update; it is deleted when you close the tab." Wording is the user's decision.
**Resolution:** Closed 2026-12-15 by /audit independent (target 125cb6b). The exhaustive "What your browser stores without consent" list is gone. The plain-language "Nothing else" section (PrivacyPage.jsx:66-73) says only that the browser remembers the theme and the cookie choice. That is true, and it no longer reads as a complete technical inventory. The two session-storage markers are technical reload guards with no personal data, and the user deliberately asked for a non-technical page.

## Independent review

**Status:** passed
**Target commit:** 125cb6b62834435e9917680838509c25da55d878
**Base commit:** 7bf0cd3666d35b967024d0cecd203cbe9c7975c6
**Base ref:** master
**Spec hash:** 3537b9f2fd049aa012c8a084268378afe4c6a240f16ea1d31951458d0e26d6ad
**Prepared by:** claude
**Builder model:** claude-opus-5-5
**Requested reviewer:** claude
**Requested model:** claude-opus-5-5
**Requested execution:** automatic
**Requested at:** 2026-12-15T16:00:34.240Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-5
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-15T16:05:00Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `7bf0cd3666d35b967024d0cecd203cbe9c7975c6..125cb6b62834435e9917680838509c25da55d878` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `git rev-parse HEAD`, `git merge-base master HEAD`, `sha256sum blueprint/context/current-feature.md`, `git status --porcelain --untracked-files=all`: pass (all match the request; only review.md and findings.md differ)
- `git diff --check 7bf0cd3..125cb6b`: pass
- `npm run build` (root): pass
- `cd frontend && npm run lint`: pass
- `curl http://localhost:3000/api/health`: pass (`"target":"local"`, user's own dev servers)
- `cd frontend && npx playwright test consent.spec.js`: pass (8 of 8)

### Evidence

- Delta reviewed: current-feature.md, consent.spec.js, PrivacyPage.jsx, CookieBanner.jsx, analyticsConsent.js (5 files, +177/-73), plus callers main.jsx, SiteFooter.jsx, SeasonLayout.jsx, App.jsx and index.html.
- Storage listener (analyticsConsent.js:80, 91-102): it acts only on the consent key or the null clear-all key, and loads GA only after `readStoredChoice` validates the stored answer. It reloads only when gtag.js is loaded and the stored answer is no longer an acceptance. Nothing on the reload path writes the key, so there is no reload loop.
- Focus (CookieBanner.jsx:19-36): the guard against the second StrictMode effect run keeps the original return target. Focus goes back to Cookie settings, or from the first-visit banner to `#main-content`. The built CSS contains the `:focus-visible` outline rules for the region.
- Privacy page: every statement was checked against the code. GA loads only after Accept. Fonts are self-hosted and there are no other third-party scripts. The backend has no IP or request logging. Reject deletes the `_ga` cookies and now also stops GA in other tabs. The theme and consent answer are the only local-storage items. No false statement was found.
- Ledger: F-23, F-24 and F-25 moved to closed with evidence. F-26 (P3, tests) added.

### Findings

- F-26 [P3] open: the other-tab Accept and cleared-answer branches of the storage listener have no browser test (non-blocking)
- F-23, F-24, F-25 closed

### Remaining risk

- `smoke.spec.js` and `responsive.spec.js` were not rerun by the reviewer (the builder reports they passed). The full browser suite was not run.
- The 2-month GA data retention stated on the privacy page can only be confirmed in GA admin (user, before push, per the spec).
- The privacy page names Cloudflare and the image servers as the services that see IP addresses. The origin host behind Cloudflare also receives the forwarded client IP, and its platform logs were not inspected. The page's claim that this site doesn't store the IP holds for the app code.
- No unit test command is configured.
