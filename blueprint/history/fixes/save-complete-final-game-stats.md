# Fix: Save complete final game stats

**Type:** Fix
**Status:** verified
**Branch:** fix/save-complete-final-game-stats
**Integration branch:** master

## The problem

Score cards fetch only the Header. With no viewers the collector stops completely.
A game can finish with no saved result, only a score (E2026 games 196-198), or
stale details (game 191 ended 91-89 with a 22-21 box score). Seven-day retention
preserves whatever was collected.

## The fix

Use the published report first, then the saved live snapshot. A final flag alone
does not prove the stats are complete. Check the feeds, box totals and last play
against the confirmed result. Reuse valid final data. Fetch missing or stale
details once per result, save them in `live` and share the work across viewers
and restarts. Complete finals need no EuroLeague requests on repeat visits.

When a score card detects a final, finish saving it even if everyone leaves.
For games with no viewers at all, use the local fixture schedule to plan a
limited number of checks while the backend is running. Propose checks at 2,
2.5, 3 and 5 hours after tip, stopping on success. Read storage first and
request a Header only if final status is unknown. Catch up on restart or first
access for unresolved games within 24 hours of tip. Skip published, cancelled,
postponed and ineligible games. No continuous idle polling or health-triggered work.

Keep existing active-game timing, correction and overtime handling. A changed
result invalidates stale details. Deduplicate work under the collector lease,
bound retries across requests, preserve valid data on failure and respect
403/429 stops. Keep the seven-day retention and warehouse precedence.

## Build steps

- [x] 1. Add database-first final capture and recovery in the live hub, collector
  and storage path. Done when a score-only final, absent details and a stale box
  score recover, and concurrent or repeated reads of a complete final make zero
  upstream calls, including after restart.
- [x] 2. Schedule bounded checks for unwatched fixtures and cover shutdown and
  restart. Done when an unseen fixture saves complete stats without a viewer,
  no additional checks run for a completed fixture, and failures stop within
  the retry budget without holding an idle lease.
- [x] 3. Repair review findings F-43 to F-47. Done when a corrected final stays
  within its retry budget while writes fail, a partly recovered final serves its
  stored stats, short Points or Evolution data is not complete, a visit recovers
  a final whose last retry met a database outage, and a visitor to a saved final
  gets its score within a few seconds however slow the feeds are.
- [x] 4. Repair F-43, F-47, F-50, F-51 and F-52 from the re-review. Done when
  live scores are published before a finished game's details are fetched, one
  recovery cannot hold up a pass for more than ten seconds, a stored final is
  served within a few seconds at any time after tip, a correction that could not
  be saved is retried after its viewer leaves, fetched details survive a write
  outage, an outage does not use up the last visit, and random combinations of
  outages, corrections, visits and restarts keep these rules.
- [x] 5. Repair F-53, F-47 and F-51. Done when a game skipped during a slow
  batch keeps its retry budget and gets its turn, a live card responds promptly
  during final corrections, and a valid feed recovered on the last attempt
  survives a failed write over a stale feed for the same score.
- [x] 6. Repair F-54, F-55 and F-56. Done when a skipped Header gets a bounded
  retry after the last scheduled check, lagging corrections preserve matching
  final stats, and shots with identifiable teams must match both scores.
- [x] 7. Repair F-58. Done when two stalled feeds cannot keep other detail feeds
  from being saved on a retry, including across restarts, without increasing
  the request concurrency, deadline or retry budget.

## Verify

Use simulated time, recorded responses and request counts in the backend live
collector, API and storage checks. Cover zero viewers, late opening, a corrected
final, overtime, publication, failed sources and concurrent reads. Run the root
build. Verify that the existing game page shows the saved box score and plays
on reload using controlled fixtures and a verified local API.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":4413,"specSha256":"2499916b8ecc1bdcd75372c055a42c7f02bb6bb785521b1ec9a6b83177df1e70","branch":"refs/heads/fix/save-complete-final-game-stats","head":"4f767288210a3eb3326308bacda6ba668d1ed96f","baseRef":"refs/heads/master","baseCommit":"54949375eb8a1a212491bc88652871ab74133e52","sourceTree":"a01fc4554c222ee67c303ef35811acefd264af99"} -->

## Findings

### save-complete-final-game-stats/F-43 [P3] closed - A corrected final that cannot be saved is fetched again every few seconds, outside the retry budget

**File:** backend/src/live/final.ts:82
**Found:** 2026-12-30 by /audit (scope: current, base live; lens: performance)
**Why it matters:** After a failed save the session reacquires the lease and reloads the stored details. If the score was corrected from 91-89 to 91-90, the stored record is for 91-89, so takeStoredDetails replaces our 91-90 record with it. finalCapture then starts a new record with 0 attempts and no wait, and all six details are requested again on every pass. In an offline probe with one score viewer, a saved 91-89, a correction and failing game writes, 10 minutes produced 297 requests (49 per detail feed). The same outage without a correction produced 9. The base commit made 4 per detail feed for a full viewer. The spec limits a result to five attempts. The extra traffic can also cause a 429, which stops live collection until the server restarts. It needs a correction and failing game writes together while someone is watching, and the ten-minute correction window ends it. Without viewers the planned checks bounded it (43 requests in a day). No existing check combines the two failures.
**Suggested fix:** In takeStoredDetails keep our record whenever it belongs to the current Header score. Take the stored sources and attempts only when the stored record is for the same result. In a scratch copy this reduced the probe to 21 requests and the finals and collector checks still passed. Add a check with a correction, failing writes and a viewer.
**Resolution:** Fixed 2026-12-31 by /implement. takeStoredDetails keeps our attempts and retry time whenever they are for the current score. Regression check in backend/scripts/check-live-finals.ts: unsavedCorrection (288 detail requests before, at most 18 now). Re-reviewed 2026-12-31 by /audit on 941fff9. The repeated requests are gone: with failing writes, a correction and one viewer polling every five seconds, ten minutes took 12 detail requests for score cards and 36 for a detail viewer, against 288 on ce1f997, and unsavedCorrection fails on ce1f997. Lowered from P1 to P3 and set back to open because the repair has a side effect. A corrected final whose writes fail through all five attempts now keeps the old box score permanently, where the unlimited requests used to recover it. F-51 has the cause and a tested fix. Close this one with F-51. Repaired again 2026-12-31 by /implement together with F-51. The attempts and retry time still survive a failed save, and the details read for the corrected score now survive with them. Regression checks: unsavedCorrection and longOutage. Closed 2026-12-31 by /audit against live at 941fff9 plus the working tree. unsavedCorrection and longOutage passed. With a corrected score, failing writes and a visit every five seconds for ten minutes, I counted six detail requests for cards and 24 for a detail viewer, including normal corrections. The correction retained its budget and the new score survived the outage. F-51 remains open for a different case with an unchanged score.

### save-complete-final-game-stats/F-44 [P2] closed - A partly recovered final can keep serving the old box score after the correct one is saved

**File:** backend/src/live/hub.ts:310
**Found:** 2026-12-30 by /audit (scope: current, base live; lens: quality)
**Why it matters:** An unattended retry drops the cached view only when the final is complete. If it repairs the box score while another feed is still missing, read() merges the older view over the saved data (hub.ts:267-269). In an offline probe a detail viewer left at 22-21, score cards saw the 91-89 final while BoxScore and Comparison were down, and a later retry saved the right box score with Comparison still down. The database held 91-89 but visitors kept getting 22-21 until a restart. This is the game 191 symptom the fix is meant to remove.
**Suggested fix:** Drop the view whenever session.results has any value for an unwatched game, since a value is only set after a successful save or a stored read. Confirmed in a scratch copy. Add a check with two failed feeds that recover at different times.
**Resolution:** Fixed 2026-12-31 by /implement. The cached view is dropped whenever storage holds the unwatched final, complete or not. Regression check in backend/scripts/check-live-finals.ts: partlyRecovered. Closed 2026-12-31 by /audit on 941fff9. partlyRecovered fails on ce1f997 and passes now. In 1,200 random offline runs without database failures (missing and stale feeds, corrections, restarts, visits) the served box score always matched storage.

### save-complete-final-game-stats/F-45 [P2] closed - A final is marked complete with Points and Evolution data that stop short of the result

**File:** backend/src/live/final.ts:18-19
**Found:** 2026-12-30 by /audit (scope: current, base live; lens: quality)
**Why it matters:** For newly fetched finals, Points and Evolution only have to be non-empty. acceptStoredFinal, used for rows from the previous version, compares the shot total and the last evolution score with the result. Details are fetched as soon as a score card sees the final, when feeds can still lag. In an offline probe the first read had 177 shot points and an evolution ending at 88-89 for a 91-89 final. It was saved as complete, no later request was made, and restarts trust the record. Shooting and game flow then miss the last baskets until the report is published. How often these two feeds lag was not observed.
**Suggested fix:** Use the same two comparisons in agrees() and call it from acceptStoredFinal, so there is one definition of a complete final. The five-attempt budget still bounds a feed that never matches. In a scratch copy the probe recovered on the second attempt and the existing checks passed.
**Resolution:** Fixed 2026-12-31 by /implement. agrees() now requires the shot points and the end of Evolution to equal the result. Regression check in backend/scripts/check-live-finals.ts: shortFeeds. Closed 2026-12-31 by /audit on 941fff9. shortFeeds fails on ce1f997 and passes now. New and stored finals use the same comparison, and a feed that never matches stops after five attempts. Not checked against real feeds.

### save-complete-final-game-stats/F-46 [P2] closed - A database outage at the last retry leaves an incomplete final unrecovered, even when it is visited

**File:** backend/src/live/hub.ts:240
**Found:** 2026-12-30 by /audit (scope: current, base live; lens: quality)
**Why it matters:** A due retry gets three quick repeats, then the next regular check, and there is none after five hours. The visitor fallback only applies when no final is known, so a known final with missing stats is never tried again by that process. In an offline probe an outage of 8 minutes at the retry 5 hours 12 minutes after tip left the box score missing for the rest of the day despite visits and unused attempts. A 6 minute outage recovered, and so did a restart. The spec asks for recovery on first access within 24 hours of tip.
**Suggested fix:** Let the one visitor retry also apply when check.result is a time that has already passed. Exclude null (complete) and Infinity (budget spent). Confirmed in a scratch copy.
**Resolution:** Fixed 2026-12-31 by /implement. One visit may also repeat a retry that was due and never happened. Complete and exhausted finals stay closed. Regression check in backend/scripts/check-live-finals.ts: lateOutage. Closed 2026-12-31 by /audit on 941fff9. lateOutage fails on ce1f997 and passes now. Complete and exhausted finals made no further requests on later visits. A visit made during the outage still spends the only retry, which was not covered before either. See F-52.

### save-complete-final-game-stats/F-47 [P2] closed - Opening a saved final can fail in the browser while its missing details are fetched

**File:** backend/src/live/hub.ts:246
**Found:** 2026-12-30 by /audit (scope: current, base live; lens: performance)
**Why it matters:** The first visitor to an unresolved final waits for the whole attempt before the saved score is returned. With hanging detail feeds that took 30 seconds in a real-time offline probe (three rounds of 10 second timeouts), or up to 40 when a Header is needed. The game page aborts after 15 seconds without an automatic retry (frontend/src/live/useRetainedGame.js:22,44) and shows "Could not load the saved game", although the score is stored. Before this change the archive was returned at once. The same pass also serves watched games, so their updates wait too. Normal feed speeds should not trigger it, and the Retry button works once the attempt ends.
**Suggested fix:** For games outside the active window, wait only a few seconds for the shared attempt, then return the stored snapshot and let the attempt finish in the background.
**Resolution:** Fixed 2026-12-31 by /implement. Outside the active window a visitor waits at most four seconds, then gets the stored game while the attempt continues. Regression check in backend/scripts/check-live-finals.ts: slowFeeds. Reopened 2026-12-31 by /audit on 941fff9. After the six-hour window the wait is now 4 seconds (30 before), so the 15 second abort on the saved game page is gone. Within six hours of tip read() still awaits the whole pass (hub.ts:250), because a game counts as active until then even when its final is stored. In a real-time offline probe with hanging detail feeds, a restart and a visit 125 or 200 minutes after tip took 30 seconds to return the stored 91-89. The base commit took 2 ms. A live score card for another game also waited 30 seconds behind that recovery (3 ms on base). Step 3 of the spec asks for a few seconds however slow the feeds are. slowFeeds only visits at minute 1000. Suggested: apply the same limit when the game already has a stored final, publish watched games before finish() runs, and add visits inside the window to slowFeeds. This fix was not tried. Repaired again 2026-12-31 by /implement. A visitor to a stored final waits at most four seconds at any time after tip, then gets the stored game. Live scores are published before finished games are completed, and one recovery stops after ten seconds, leaving the rest to the next attempt. Regression checks in backend/scripts/check-live-finals.ts: slowRecovery and slowFeeds. Reopened 2026-12-31 by /audit against live at 941fff9 plus the working tree. slowFeeds and slowRecovery passed. The saved score returned in 4.01 s, but a concurrent live card took 40.055 s, beyond the 40 s client timeout at frontend/src/live/scores.js:70. Reproduce with a Header-only final saved at minute 115, restart at minute 120, a full read of that game and a score read for another game in progress at 22-21. Allow both Headers and the schedule to respond immediately and hang only the detail feeds until cancellation. During corrections, collector.ts:163-176 queues all six details in poll() before session.ts:269 publishes the scores. Three pairs time out over 30 s, then finish() takes another 10 s. hub.ts:326 waits for that pass when the live card has no saved final. Split final detail work out of the pre-publication poll, preserve correction cadence and test this combination. slowRecovery currently omits the other card at minute 120. Repaired 2026-12-31 by /implement. The collector checks Headers before selecting live details. Final details, including corrections for an open game, run after score publication under the shared deadline. The expanded slowRecovery check used independent restarts at minutes 120 and 200 with a live 22-21 card. Both card reads took less than one second. The saved final returned within six seconds, and both passes ended within twelve seconds including overhead. Closed 2026-12-31 by /audit at 3aee987 against live. slowRecovery and slowFeeds passed. Cards admitted to the same pass at minutes 120 and 200 returned in under a second, before the final details. The saved game also returned within the limit when Headers hung. In a separate probe a brand-new card arriving 100 ms into recovery waited 9.91 s for the next pass, within the ten-second recovery limit. The saved score returned in 4.01 s.

### save-complete-final-game-stats/F-50 [P2] closed - A corrected score is lost when its save fails and the viewer leaves

**File:** backend/src/live/hub.ts:313
**Found:** 2026-12-31 by /audit (scope: current, base live; lens: quality)
**Why it matters:** Once a final is complete its check has result null and no next time. If a score card then sees a correction and the save fails, the pass ends as unavailable and settle() is skipped, so the check stays closed. When the viewer's 60 second grace ends, nothing tries again. In an offline probe 91-89 was saved, a card saw 91-90 at minute 117, writes failed for two minutes and the viewer left. Storage still held 91-89 as a complete final at minute 1000 and after a restart. A visit at minute 200 repaired it, a visit at minute 500 did not. Until the report is published, visitors after a restart get the wrong final score, and no check looks at the Header again. The same probe on ce1f997 gave the same result, so it is not caused by the F-43 to F-47 repairs. No existing check has the viewer leave before a correction is saved.
**Suggested fix:** When a pass ends as unavailable or standby, call settle() for watched games whose check has a result but which are missing from session.results. That returns them to the next regular check. In a scratch copy the correction was saved at the next check in all three cases and the finals check still passed. Add that scenario.
**Resolution:** Fixed 2026-12-31 by /implement. When a pass cannot save a watched final, its check reopens and is retried after the viewer leaves. Regression checks: lostCorrection and randomEvents. Closed 2026-12-31 by /audit against live at 941fff9 plus the working tree. lostCorrection passed for failed writes and a database outage. The watched result is cleared before polling, and interrupted() reopens the check after a failed save. The 91-90 correction replaced 91-89 after the viewer left and remained available across restart without further feed calls.

### save-complete-final-game-stats/F-51 [P3] closed - Final stats fetched during a long write outage are discarded and the retry budget is spent

**File:** backend/src/live/final.ts:74
**Found:** 2026-12-31 by /audit (scope: current, base live; lens: quality)
**Why it matters:** After a failed save, takeStoredDetails replaces our fetched details with the older stored ones but keeps the attempt count. If writes keep failing while reads work, all five attempts fetch the right stats and drop them. The first save that works then stores the final with the old box score and a spent budget, which a restart also respects. In an offline probe a detail viewer left at 22-21, writes failed until 305 minutes after tip, and the game stayed at 91-89 with a 22-21 box score after visits and a restart (30 detail requests). An outage ending at 200 minutes recovered. A corrected final behaves the same way since the F-43 repair. It needs about three hours of failed writes and an older stored row. The spec asks to preserve valid data on failure.
**Suggested fix:** When the stored record is not for the same result, keep the details listed in our own capture and their sources. In a scratch copy both cases kept the right box score with 6 detail requests, and the finals check still passed. Add a check with an outage longer than the budget.
**Resolution:** Fixed 2026-12-31 by /implement. takeStoredDetails keeps the details we read for the current score that storage does not have yet. Regression checks: longOutage and randomEvents. Reopened 2026-12-31 by /audit against live at 941fff9 plus the working tree. longOutage passes for a changed Header. With the same 91-89 Header, save a valid but lagging 89-89 box at minute 120. Keep it behind at 122, 132 and 162. Return the correct box at 252 and fail just that write. The in-memory snapshot was complete. Restore writes at 254 and visit at 600. Storage still had 89-89 with five attempts spent. Repeated separately with Points, Evolution and PlayByPlay, each lost its successful last update. At final.ts:79-81 both captures list the feed, so the old value wins even when it contradicts the score. Keep a matching in-memory feed over a stored one that fails agrees() for the same result, preserve the budget and add a last-write regression. Repaired 2026-12-31 by /implement. takeStoredDetails now retains a matching in-memory feed over a stored feed that contradicts the same final score. lastWrite exercises the failed fifth write separately for BoxScore, Points, PlayByPlay and Evolution. Each recovery saved the valid feed without a sixth request and stayed quiet after restart. Closed 2026-12-31 by /audit at 3aee987 against live. lastWrite and longOutage passed. I also repeated the failed fifth write with score-only visits from minute 252.2. Each of BoxScore, Points, PlayByPlay and Evolution retained the matching 91-89 data with exactly five requests and five recorded attempts.

### save-complete-final-game-stats/F-52 [P3] closed - A visit during an outage spends the only late retry of a final

**File:** backend/src/live/hub.ts:245
**Found:** 2026-12-31 by /audit (scope: current, base live; lens: quality)
**Why it matters:** After the regular checks one visit may repeat the search, and revisited is set before the attempt runs. If that attempt cannot save or another server holds the lease, later visits never try again. In an offline probe the box score was missing, writes failed from minute 301 to 400 and someone visited at minute 380. A visit at minute 600 did not recover it, with four attempts left. Without the visit at 380 it recovered. A restart also recovers it. A full database outage rarely triggers this, because the schedule read fails first unless it was cached within the last minute.
**Suggested fix:** Clear revisited when the pass ends as unavailable or standby, with a minimum wait of a few minutes so visits cannot repeat it freely.
**Resolution:** Fixed 2026-12-31 by /implement. A visit made while the pass cannot save no longer counts as the one late retry. The next visit may try again after 15 minutes. Regression checks: visitDuringOutage and randomEvents. Closed 2026-12-31 by /audit against live at 941fff9 plus the working tree. visitDuringOutage passed. Separate late visits at minute 380 with either a busy lease or failed writes recovered all six details at minute 600 after the block cleared. interrupted() delays the next permitted visit by 15 minutes. The ordinary four Header checks and one late search remain bounded when Header itself is unavailable.

### save-complete-final-game-stats/F-53 [P1] closed - Slow games can exhaust another final's retries without requesting its stats

**File:** backend/src/live/collector.ts:181-206,213-217
**Found:** 2026-12-31 by /audit (scope: current against live, lenses: quality, performance, tests)
**Why it matters:** finish() shares a ten-second deadline across games. drain() always takes the first available queue, but endAttempt() charges every pending game even if no worker ever reached it. In a real-time offline check, three unattended fixtures tipped together. All three Headers returned 91-89 immediately. Games 196 and 197 hung only on detail feeds until their abort signals fired. Game 198 had all feeds ready. At minutes 120, 122, 132, 162 and 252 the first two games took all four workers. Game 198 persisted five attempts with one Header request and zero detail requests. Its saved data still contained only Header at minute 600. This reproduces the reported failure on a healthy game.
**Suggested fix:** Keep the shared time and concurrency limits. Give unstarted games priority on the next pass, and charge a detail attempt only when work actually starts for that result. Bound deferrals within the recovery window and avoid a busy loop. Add a three-game regression that serves a healthy third game while the first two time out, then check quiet reads after restart.
**Resolution:** Repaired 2026-12-31 by /implement. The collector records which games actually start detail requests. An unstarted game keeps its budget and retries after one minute, with fewer attempts taking priority. slowBatch reproduced one spent attempt before the repair. It now verifies zero attempts for the skipped game, six successful detail reads on its next pass, lease release and no upstream requests on reload after restart. Closed 2026-12-31 by /audit at 3aee987 against live. slowBatch passed. With four workers stalled on two games, the third confirmed final spent zero attempts. Its next pass fetched all six details, released the lease and needed no request on restart. F-54 covers a separate path before a game has a confirmed Header.

### save-complete-final-game-stats/F-54 [P1] closed - Stalled Headers can leave another unattended game without a single check

**File:** backend/src/live/collector.ts:198 and backend/src/live/hub.ts:184-188
**Found:** 2026-12-31 by /audit (scope: current against live at 3aee987, lenses: quality, performance, tests)
**Why it matters:** During catch-up at minute 600 I scheduled five unwatched games. The first four Headers stalled until their abort signals fired. The fifth game had all seven feeds ready. Only games 196 through 199 received a Header request. Game 200 had no saved row and its next check was Infinity, including after pulses at 601 and 610. The Header drain returns the set of started games, but finish() ignores it. A game with no confirmed Header is outside the detail retry logic and the hub counts the skipped check as finished. After five hours, no regular check remains. This violates step 5 for skipped games before the result is known.
**Suggested fix:** Pass the skipped Header keys back to the scheduler. Defer them briefly within the 24-hour window and give them priority over already tried games, keeping the concurrency and time limits. Add the five-game startup case and verify that a healthy fifth game saves without a viewer.
**Resolution:** Repaired 2026-12-31 by /implement. The collector reports skipped Headers separately from attempted reads. The hub preserves the existing bounded deferral and prioritizes deferred work. skippedHeader stalled four Headers at minute 600. Game 200 received no request before the repair. It now saves all seven feeds at 602 with no further calls at 610 or 1000. Closed 2026-12-31 by /audit against live through 3aee987 plus working tree repairs. I traced the skipped keys from finish() through LiveSession to settle() and reran skippedHeader. Four stalled Headers used the first pass. The fifth game completed on the deferred pass, with 11 requests total and no idle lease.

### save-complete-final-game-stats/F-55 [P2] closed - A lagging correction can overwrite an already valid final box score

**File:** backend/src/live/collector.ts:207-220,250-252 and backend/src/live/final.ts:39-42
**Found:** 2026-12-31 by /audit (scope: current against live at 3aee987, lens: quality)
**Why it matters:** I saved a complete 91-89 game at minute 115. At minute 117 a detail viewer triggered a correction. Header still said 91-89 while BoxScore returned a well-formed 22-21. The collector replaced the good box before checking agreement. After the same lag through five attempts and a restart with healthy feeds, a visitor at minute 700 got the 91-89 Header with a 22-21 box. The saved 91-89 details were lost. The failed-write protection in takeStoredDetails cannot help once a stale update commits.
**Suggested fix:** When a detail for the same confirmed score already agrees, keep that value if a correction contradicts the result. Continue to accept matching corrections, track a contradiction for a bounded recheck and allow a new Header to change the result. Add a test that begins with a complete final and tries to replace its box with a stale one.
**Resolution:** Repaired 2026-12-31 by /implement. A detail that contradicts an unchanged final cannot replace a matching feed. The failed observation leaves the valid data intact and the existing correction schedule allows another check. laggingCorrection reproduced 22-21 over 91-89 before the repair. It now retains the final, accepts a matching player minutes correction and restores the game without new requests. Closed 2026-12-31 by /audit against live through 3aee987 plus working tree repairs. laggingCorrection passed. I also restarted immediately after saving 91-89 and served 22-21 details with the same final Header at minutes 117, 119, 121 and 123. The box, last scoring play, shots and Evolution still matched 91-89 on another restart at 600, with zero new requests.

### save-complete-final-game-stats/F-56 [P3] closed - Points from the wrong teams can pass final validation

**File:** backend/src/live/final.ts:19
**Found:** 2026-12-31 by /audit (scope: current against live at 3aee987, lens: quality)
**Why it matters:** Points checks only the combined total. In a controlled 91-89 final with both team codes available, shot rows adding up to 89 for the home team and 91 for the away team were marked complete. A corrected feed was available from minute 122, but after restart a visit at 600 still showed reversed totals and Points had been requested only once. The shooting views group shots by team. The frequency of such corrections in real games is unknown.
**Suggested fix:** When distinct Header team codes are present and shot teams can be identified, check the two totals separately. Retain the combined check when the codes are unavailable. Cover an unchanged total with a corrected scoring team.
**Resolution:** Repaired 2026-12-31 by /implement. Points now checks team attribution against both distinct Header codes when available, falling back to the combined score if attribution is incomplete. swappedShots reproduced the false completion, then verified recovery of the reversed 89-91 totals to 91-89 and quiet reads after restart. Closed 2026-12-31 by /audit against live through 3aee987 plus working tree repairs. swappedShots passed with two Points requests. I also restarted between the reversed feed at 120 and the correction at 122. The next restart at 600 returned 91 for A and 89 for B with no new requests.

### save-complete-final-game-stats/F-58 [P1] closed - Two timed-out feeds can prevent every other detail feed for the same final from ever being requested

**File:** backend/src/live/collector.ts:218-228,241-245
**Found:** 2027-01-01 by /audit independent current (master through 03e54e9, lenses: quality, performance, tests)
**Why it matters:** An offline probe used one unattended 91-89 final. Header and four detail feeds returned immediately when requested. Only BoxScore and PlayByPlay waited for cancellation. At minutes 120, 122, 132, 162 and 252, those same two feeds took both per-game workers until the shared deadline. Each pass charged an attempt. At minute 600 storage still held only Header, with five attempts spent and zero requests for Points, Evolution, Comparison or ShootingGraphic. The existing slowBatch check covers a skipped game but misses skipped feeds within one game.
**Suggested fix:** Give the remaining missing feeds a turn on subsequent attempts, for example by rotating the first pair using the stored attempt count. Keep the ten-second deadline, concurrency limit and five-attempt cap. Add the single-game timeout case and verify the four healthy feeds survive a restart.
**Resolution:** Fixed 2027-01-01 by /implement. Retries serve feeds in order of their saved deadlines, starting with feeds that have no deadline. The slowPair regression failed on 03e54e9 with six missing feeds. With the repair, four healthy feeds were saved on the second attempt and only the stalled pair needed requests after restart. The existing deadlines and attempt limits are unchanged.
Closed 2027-01-02 by /audit independent current at 4f76728. I traced the saved per-feed deadlines through restore and retry ordering. The slowPair check passed across two restarts with 2, 8 and 10 cumulative detail calls. All four responsive feeds were saved by attempt two. The four-worker limit, two requests per game, ten-second deadline and five attempts per result remain in place. The full finals suite passed.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 4f767288210a3eb3326308bacda6ba668d1ed96f
**Base commit:** 54949375eb8a1a212491bc88652871ab74133e52
**Base ref:** refs/heads/master
**Spec hash:** 2499916b8ecc1bdcd75372c055a42c7f02bb6bb785521b1ec9a6b83177df1e70
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2027-01-01T23:28:55.286Z
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2027-01-01T23:31:19.444Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base refs/heads/master HEAD`, `git status --porcelain=v1 -uall`, `Get-FileHash blueprint/context/current-feature.md` and `git diff --check master...HEAD` passed.
- From backend, `npm run build -- --noEmit` passed.
- `node --import tsx scripts/check-live-collector.ts` passed.
- `node --import tsx scripts/check-live-api.ts` passed on loopback.
- `node --import tsx scripts/check-live-storage.ts` passed in memory.
- `node --import tsx scripts/check-live-finals.ts` passed with all 28 checks.

## Evidence

- Reviewed the verified spec, readiness notes, backend startup, live catalog, hub, collector, state, final validation, storage, fixtures and checks across the recorded range. Excluded the review and findings records from code scope. Checked request scoping, parameterized storage, lease ownership, cancellation, retry limits, correction handling and response timing.
- slowPair saved all four responsive feeds on attempt two after restart. A second restart requested only the two missing feeds. slowBatch, skippedHeader, budget, slowRecovery, randomEvents and shutdown passed. No focused, skipped or placeholder tests found in the changed checks.

## Findings

- F-58 closed. No new findings or outstanding P0 or P1 issues.

## Remaining risk

- F-48 and F-57 remain open. F-49 remains unverified. They concern schedule additions, storage cleanup timing and late scoring corrections.
- No live upstream requests, scratch PostgreSQL integration, emitting root build or browser verification in this isolated review. Check was not required.
