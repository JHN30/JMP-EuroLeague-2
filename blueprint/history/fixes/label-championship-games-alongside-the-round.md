# Fix: Label championship games alongside the round

**Type:** Fix

**Status:** verified

**Branch:** `fix/label-championship-games-alongside-the-round`

## The problem

Impeccable Round 2 F9. The final appears as an ordinary numbered round.

## Build steps

- [x] Share a Final Four game label between Game and Compare. Done when verified finals retain their round and semifinals stay distinct.

## Verify

Check the championship game, semifinal and Compare on mobile and desktop.

## Evidence

Four browser checks passed for the semifinal, final, game return link and narrow game layout.

Passed npm run build and Playwright with local data. Browser command arguments included compare.spec.js game-overview.spec.js responsive.spec.js -g "Final Four tallies|phase change keeps|Game detail does|championship label".


<!-- blueprint:completion {"schemaVersion":1,"specBytes":816,"specSha256":"2dffb004dffdc6479a7cfaa6e682df99833054d909a16db523b034f33245fd56","branch":"refs/heads/fix/label-championship-games-alongside-the-round","head":"fa7848fb0bf0d2c56fca65fe72a285b5fddf63bb","baseRef":"refs/heads/master","baseCommit":"fa7848fb0bf0d2c56fca65fe72a285b5fddf63bb","sourceTree":"a55da70e97c5c73ac66e8a9e52a678c9e849ff13","absentOptional":[]} -->
