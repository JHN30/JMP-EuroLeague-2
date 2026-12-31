# Fix: Reuse game calculations while paging and updating box scores

**Type:** Fix
**Status:** verified
**Branch:** fix/reuse-game-calculations-while-paging-and-updating-box-scores
**Integration branch:** live

Batch 13 covers PERF-12 from the local performance report.

## The problem

Showing 60 more plays rebuilds periods, running scores and the whole filtered event list. The box score joins advanced rows and scans for highs again on unrelated renders. Player Shooting already memoizes both shot arrays and picker choices. Its otherShots is a short label, and the position query already returns a stable array.

## The fix

Cache pure game calculations by their inputs. Keep chronological score propagation before filtering and newest-first display. Preserve all controls, API data, responsive columns, loading states and empty games. No change to Shooting unless verification shows a gap.

## Build steps

- [x] **Play-by-play.** Add a regression test for pagination, ordering and filtering. Memoize periods, running scores and filtered reverse order. *Done when* paging performs no full event passes and filters reset the page correctly.
- [x] **Box scores.** Memoize advanced row attachment and game highs. *Done when* both views and phone columns preserve the expected highlights and values.

## Verify

Check the local database target, run affected game and shooting specs, lint changed frontend files, build both apps and review the diff for stale data and mutation.

## Verification and audit

- Before the change, paging in the 140-event development fixture added four map passes and two filter passes. The same test now adds zero. Selecting one team resets paging, keeps scores from the other side and reruns only filtering and ordering.
- All 20 local Chromium cases in the four affected files passed. A subsequent run of the three game files passed 13/13 including the added desktop-to-phone tied-highs case. The root build, ESLint on all three changed frontend files and whitespace checks passed.
- The audit found no new issues. Only the fresh result of filter is reversed. Periods and scores depend on events, filtering on scores and all three choices, advanced rows on source data and availability, and highlights on players and the active columns. All hooks run even for an empty log. The browser counter is confined to one test page. No API, storage or permissions changed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2397,"specSha256":"b80b7a37027cdd0063697cef49d2304f8ad0d9869aa57b657f663fe2e0f794e1","branch":"refs/heads/fix/reuse-game-calculations-while-paging-and-updating-box-scores","head":"6f0667479003f48d5b8728d1f4c8656ae1ac489f","baseRef":"refs/heads/live","baseCommit":"6f0667479003f48d5b8728d1f4c8656ae1ac489f","sourceTree":"2018646e042cbf169dc388c587ea77b4eb20f062","absentOptional":[]} -->
