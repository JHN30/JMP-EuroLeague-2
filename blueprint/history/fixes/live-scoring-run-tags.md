# Fix: Live scoring run tags

**Type:** Fix
**Status:** verified
**Branch:** fix/live-scoring-run-tags

## The problem

Key plays and Play-by-play labeled only the first score to reach five unanswered points. Replaying a run from 15-17 to 35-17 left the label at 6-0 on the 21-17 basket. A tie or lead change could also hide a run in Key plays.

## The fix

Show a single badge on the latest score once the active run reaches five unanswered points. Clear it as soon as the opponent scores. Include made free throws, carry the total across quarters and restart after gaps in the feed. Show the run alongside any tie or lead change. Keep completed runs in Game flow and the separate six-point threshold for counting runs in Team comparison.

## Build steps

- [x] Share the active run between the scoreboard, Key plays and Play-by-play, including Key moments. Done when the label follows each new score, clears after an answer and survives grouped free throws.
- [x] Check the other run displays and cover both teams in browser tests. Done when the scoreboard, Game flow, Team comparison and archived game calculation agree on the same scoring sequence.

## Verify

- Replayed the score sequence on desktop. The badge moved from 6-0 to 12-0 to 18-0 to 20-0. Team comparison counted one run of six or more. The archived game calculation also returned 20-0.
- On mobile, an away free throw took the lead and reached 5-0. The second throw updated the same row to 6-0 and preserved the lead change.
- Verified 5-0, 7-0, 10-0 and 13-0, then a timeout and an opposing free throw. The timeout kept the badge and the free throw cleared it. Five focused browser tests passed on the local target after the active-only change. The root build, offline live-client checks and ESLint on changed frontend files passed.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":1803,"specSha256":"7746e370ce0b8ae9654b8062ac84147cb9ad226187b603e70905f3e508430ed9","branch":"refs/heads/fix/live-scoring-run-tags","head":"c3f141a843bca009f1b5f06145d1e6b9fd5a1874","baseRef":"refs/heads/live","baseCommit":"c3f141a843bca009f1b5f06145d1e6b9fd5a1874","sourceTree":"ff32dc0293f68260a9ec0913419cd53df9739872","absentOptional":[]} -->
