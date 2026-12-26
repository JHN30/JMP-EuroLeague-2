# Fix: Teams directory cards

**Type:** Fix
**Status:** verified
**Branch:** fix/teams-directory-cards

## The problem

The Teams directory orders some clubs by sponsors, gives records little context and silently drops them when standings fail.

## The fix

Apply approved design D to the season directory without search or sorting controls. Order clubs by displayed name A–Z. Keep direct links to existing profiles, team colors, crests, city and country, rank, W–L and last five. Preserve season and group context and explain missing data. Keep club detail pages and shared site controls unchanged.

## Build steps

- [x] Implement the responsive cards, matching loading state and focused browser coverage. Done when the grid matches D in both themes, names stay alphabetized, links open season profiles, and missing standings do not block the directory.
- [x] Align the club count and stage with the right edge of the grid. Done when the heading stays left and the season context fits on phones and desktop.

## Verify

Run the frontend build, targeted lint, teams-layout and responsive Playwright specs with a local API. Inspect desktop and phone screenshots, older seasons, keyboard navigation and retry.

Verified locally with npm run build, ESLint on the changed JSX and spec, and 31 passing Chromium tests in teams-layout.spec.js and responsive.spec.js. Inspected phone and desktop screenshots with real crests in both themes, including archived seasons. Checked keyboard focus with the first-visit banner and return from club profiles.

Checked both current and completed season header alignment at 320, 390 and 1440 px.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1633,"specSha256":"bb0491a2005e1ac53fdbfd266625f95b86429dbc63c372123574d9d4be3ead7c","branch":"refs/heads/fix/teams-directory-cards","head":"f23aca99a4adf8ff068bb51f9e3766000562ab81","baseRef":"refs/heads/live","baseCommit":"f23aca99a4adf8ff068bb51f9e3766000562ab81","sourceTree":"bb7e70d946b163327705d970bf1d0a95ff32ac77","absentOptional":[]} -->
