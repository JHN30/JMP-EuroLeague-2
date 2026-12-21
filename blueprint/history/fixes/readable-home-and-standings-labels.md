# Fix: Readable Home and Standings labels

**Type:** Fix
**Status:** verified
**Branch:** fix/readable-home-and-standings-labels

## The problem

Impeccable F20. Important records, status chips, tier headings and result badges fall below 12px.

## The fix

Use the existing 12px metadata scale on Home and Standings. Keep the mobile table, card footers, qualification badges and desktop highlights readable without horizontal page overflow.

## Build steps

- [x] Implement and verify the behavior above in the existing design, including narrow and desktop layouts.

## Verify

Confirm local API health. Run home-layout.spec.js home-form-chart.spec.js grouped-standings.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":746,"specSha256":"caba3f46001b804ef00dd01884ffaad3faba5ebe439544f20c46b4418d8e6ed8","branch":"refs/heads/fix/readable-home-and-standings-labels","head":"d8719a4f599c7812178f4ba30f5fb7b1b05e3661","baseRef":"refs/heads/master","baseCommit":"d8719a4f599c7812178f4ba30f5fb7b1b05e3661","sourceTree":"3ff3b9bdcdec308fe81c0e721c0922509fff7ccc","absentOptional":[]} -->
