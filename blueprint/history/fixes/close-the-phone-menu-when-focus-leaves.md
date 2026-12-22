# Fix: Close the phone menu when focus leaves

**Type:** Fix

**Status:** verified

**Branch:** `fix/close-the-phone-menu-when-focus-leaves`

## The problem

Impeccable Round 2 F3. Tab could move onto a page link hidden behind the open menu.

## Build steps

- [x] Close the navigation disclosure when focus exits in either direction. Keep the closing panel out of the tab order and preserve Escape, touch dismissal and navigation. Done when focus always reaches visible controls.

## Verify

Use Tab and Shift+Tab past both boundaries, Escape and immediate Tab during close. Exercise navigation and theme controls and check desktop navigation.

## Evidence

34 tests passed. Chromium keyboard checks verified forward and reverse exit, focus after Escape and immediate Tab, and keyboard theme activation. Phone and desktop checks covered both themes.

Passed npm run build and Playwright with local data. Specs: phone-menu.spec.js urls-and-titles.spec.js responsive.spec.js.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":975,"specSha256":"2d71f5b3b43325508b65c9212fa8f465a3028eb5b5131a7a3335350ec4b7a69b","branch":"refs/heads/fix/close-the-phone-menu-when-focus-leaves","head":"e4ae86524b014d80c8173e3537dccb719c22a291","baseRef":"refs/heads/master","baseCommit":"e4ae86524b014d80c8173e3537dccb719c22a291","sourceTree":"f84a9a9e0d5218e8c56af394e7bae12214494c47","absentOptional":[]} -->
