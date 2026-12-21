# Fix: Readable recent form

**Type:** Fix
**Status:** verified
**Branch:** fix/readable-recent-form

## The problem

Impeccable F10. Home form uses color alone and lacks a visible reading order.

## The fix

Use a tall mark for a win and a dot for a loss with a visible oldest-to-newest key in both Home panels. Preserve accessible results and omit the key without data.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run home-form-chart.spec.js home-layout.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":651,"specSha256":"8d75c37a82430d80b79e80c41fe88820769b4c82a2dff66bd02f8fb5c7ed7005","branch":"refs/heads/fix/readable-recent-form","head":"10ef2edc9d5118e03a960f27235ca56d4d0b8d0d","baseRef":"refs/heads/master","baseCommit":"10ef2edc9d5118e03a960f27235ca56d4d0b8d0d","sourceTree":"a33f644836c17a2c6e2a453960b6a421e1fb9e34","absentOptional":[]} -->
