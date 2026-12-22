# Fix: Link missing games to the season schedule

**Type:** Fix

**Status:** verified

**Branch:** `fix/link-missing-games-to-the-season-schedule`

## The problem

Impeccable Round 2 F15. A missing game gives no inline recovery on phones.

## Build steps

- [x] Add the formatted season and direct Games link alongside the missing-game message. Done when 404 recovery works without changing retries or the back link.

## Verify

Check the direct action at phone width, all detail back links and an unreadable game address.

## Evidence

Four checks passed including the 320px recovery link, missing slug, and detail back links.

Passed npm run build and Playwright with local data. Browser command arguments included detail-back-links.spec.js readable-addresses.spec.js responsive.spec.js -g "not-found|missing game|Game detail does|unknown code".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":848,"specSha256":"a8de2314e4a3cc60529524fd93698f0583a7e0db9f23d8ae2841aae1ad88e515","branch":"refs/heads/fix/link-missing-games-to-the-season-schedule","head":"ce935aeaa6cefb5e74345e555a03d101bcb99a99","baseRef":"refs/heads/master","baseCommit":"ce935aeaa6cefb5e74345e555a03d101bcb99a99","sourceTree":"c0d6f492198aba64530c86a6ca1566bb1ca9fdbf","absentOptional":[]} -->
