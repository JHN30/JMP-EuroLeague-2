# Fix: Keep Latest scores badges beside scorer points

**Type:** Fix
**Status:** verified
**Branch:** fix/keep-latest-scores-badges-beside-scorer-points

## The problem

Home's Latest scores footer in `frontend/src/dashboard/RecentResults.jsx` allows
the badge to wrap before the scorer's surname shrinks. At 360 CSS pixels with
a 22px root font, both Ward and Strazel show `BLOWOUT +26` on a second line.

## The fix

Keep the centered footer on one line. Give the club code, points and badge
their full width. Let only the surname shrink and show an ellipsis when needed.
Preserve the full scorer details in the tooltip and screen reader text. Respect
text scaling and avoid horizontal page overflow. Leave result data and badge
wording unchanged.

## Build steps

- [x] Adjust the Latest scores footer and add a focused regression case in
   `frontend/e2e/home-layout.spec.js`. Done when both reported rows keep
   `19 PTS` and `BLOWOUT +26` fully visible side by side at the reproduced
   size, and surnames display in full wherever they fit.

## Verify

- Confirm `/api/health` reports `target: local` before browser checks.
- On `/2026/home`, check Latest scores at 320, 360 and 390 CSS pixels with
  default text and at 360px with a 22px root font. Check a long surname,
  a row without a badge and a desktop width for clipping or overflow.
- From `frontend`, run `npx playwright test home-layout.spec.js responsive.spec.js`.

## Results

- Both apps built with `npm run build`. All 37 Playwright checks passed locally.
- Chromium kept the full names and badges together at default text sizes at
  320, 360, 390 and 1280px. At 360px with a 22px root font, only the surnames
  shortened. At 320px with the same enlarged text the badge can still wrap
  to prevent overlap when the club, points and badge cannot fit together.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1830,"specSha256":"1ee3dc3a1bb733757f0f99b8a5c7423dfade2616894bb7888fdaa8a4c2f59bd4","branch":"refs/heads/fix/keep-latest-scores-badges-beside-scorer-points","head":"2fb3af154a3a1c5efd35629e3cdbd6b3b24d77f2","baseRef":"refs/heads/live","baseCommit":"2fb3af154a3a1c5efd35629e3cdbd6b3b24d77f2","sourceTree":"e7d943b975de0cc9cc5c06dc2803182d7ebedeec","absentOptional":[]} -->
