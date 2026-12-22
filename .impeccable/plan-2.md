# JMP EuroLeague improvement plan · Round 2

The 22 December 2026 frontend critique scored **25/40**. It identified **29 findings**, with 6 major, 16 minor and 7 polish items. No blockers were found.

Follow the [work order in the main plan](plan.md#work-order) and track completion here. The finding numbers restart at F1. Include `.impeccable/plan-2.md` in commands to distinguish the two rounds.

## Review one page at a time

Pick a page below to run a fresh critique. The links point to related findings from the app-wide review, including issues that cross page boundaries. A dash means no specific item was mapped. Live covers only the main site's entry page. The separate broadcast app is outside this review.

| Page | Related findings | Review command |
|---|---|---|
| Home | [F27](#f27), [F28](#f28) | `$impeccable critique frontend/src/dashboard/Dashboard.jsx` |
| Live entry | — | `$impeccable critique frontend/src/live/LivePage.jsx` |
| Overview | — | `$impeccable critique frontend/src/season/SeasonOverviewPage.jsx` |
| Standings | [F8](#f8), [F29](#f29) | `$impeccable critique frontend/src/standings/StandingsPage.jsx` |
| Games | [F2](#f2) | `$impeccable critique frontend/src/games/FixturesPage.jsx` |
| Game detail | [F2](#f2), [F4](#f4), [F9](#f9), [F13](#f13), [F15](#f15), [F17](#f17), [F26](#f26) | `$impeccable critique frontend/src/games/GameDetailPage.jsx` |
| Teams | — | `$impeccable critique frontend/src/teams/TeamsPage.jsx` |
| Team profile | [F11](#f11) | `$impeccable critique frontend/src/teams/TeamPage.jsx` |
| Players | [F16](#f16) | `$impeccable critique frontend/src/players/PlayersPage.jsx` |
| Player profile | [F4](#f4), [F11](#f11), [F14](#f14) | `$impeccable critique frontend/src/players/PlayerPage.jsx` |
| Leaders | [F1](#f1), [F5](#f5) | `$impeccable critique frontend/src/leaders/LeadersPage.jsx` |
| Records | [F10](#f10) | `$impeccable critique frontend/src/records/RecordsPage.jsx` |
| Compare | [F1](#f1), [F5](#f5), [F6](#f6), [F7](#f7), [F9](#f9), [F12](#f12), [F18](#f18), [F19](#f19), [F20](#f20), [F21](#f21), [F23](#f23), [F24](#f24), [F25](#f25) | `$impeccable critique frontend/src/comparisons/ComparisonsPage.jsx` |
| Head-to-head | [F6](#f6), [F24](#f24) | `$impeccable critique frontend/src/comparisons/HeadToHeadPage.jsx` |
| Postseason | [F9](#f9) | `$impeccable critique frontend/src/postseason/PostseasonPage.jsx` |
| Shared navigation | [F2](#f2), [F3](#f3), [F8](#f8) | `$impeccable critique frontend/src/season/SeasonLayout.jsx` |
| Shared tabs and filters | [F17](#f17), [F21](#f21), [F22](#f22) | `$impeccable critique frontend/src/lib` |
| Privacy | — | `$impeccable critique frontend/src/PrivacyPage.jsx` |
| Page not found | — | `$impeccable critique frontend/src/NotFoundPage.jsx` |

## Findings

These are recommendations for later review. Check the current behavior before choosing a fix. Use `$fix` with the finding and plan path, then `$implement` with the suggested Impeccable command after spec approval. Verify on phone and desktop in both themes. Use `$complete` to archive the work and check off the verified item. Source locations are relative to `frontend/src` at commit `feadfbf`.

### P1 · Major · 6

<a id="f1"></a>

- [x] **F1 · Final Four statistics** — Final Four figures and postseason ratings feed one verdict. Separate scopes and count only like-for-like measures. Check 2025 game 406. The Final Four differential was +12.5, while postseason margin of victory was +19.8.

  **Verified locally.** For OLY vs MAD from game 406, the original comparison counted 16 measures and showed 24 to 13. Using the Final Four alone gives **9 measures** in Overview and **13 to 10** in Statistics. Both clubs played two games in that phase. Postseason ranks cover ten clubs, with five games for OLY and six for MAD.

  `leaders/teamData.js:118`, `teams/teamLeague.js:9` · `$impeccable harden F1 (Final Four statistics) from .impeccable/plan-2.md`

<a id="f2"></a>

- [x] **F2 · Unavailable season links** — An unavailable season reuses its game number in the current year. Show the unavailable season and explicit destinations. The address `/1999/games/1` opened a 2026 game. Keep intentional season switches from a game going to the selected Home.

  `season/SeasonLayout.jsx:142` · `$impeccable harden F2 (Unavailable season links) from .impeccable/plan-2.md`

<a id="f3"></a>

- [x] **F3 · Keyboard focus in the mobile menu** — Tab moves behind the open panel. Close on focus exit or contain focus and restore it.

  `season/SiteMenu.jsx:63` · `$impeccable harden F3 (Keyboard focus in the mobile menu) from .impeccable/plan-2.md`

<a id="f4"></a>

- [x] **F4 · Player phase from a box score** — The profile loses the game phase and hides the sample. Pass the phase and show a labeled selector and game count. Vezenkov showed 34 games and 19.4 PTS in the regular season versus 2 games and 14.0 in the Final Four.

  `games/PlayerLink.jsx:10`, `players/PlayerPage.jsx:78` · `$impeccable clarify F4 (Player phase from a box score) from .impeccable/plan-2.md`

<a id="f5"></a>

- [x] **F5 · Partial comparison results** — Advanced loading or failure silently changes the verdict. Track all contributing queries and label partial data with Retry. With the advanced request returning 503, the same matchup showed 5–4 across nine measures instead of 10–6 across sixteen.

  `leaders/teamData.js:141`, `comparisons/CompareTeamOverview.jsx:81` · `$impeccable harden F5 (Partial comparison results) from .impeccable/plan-2.md`

<a id="f6"></a>

- [x] **F6 · Group and phase labels** — Regular-season positions lack phase and group context. Name the stage and group next to each rank. Check OLY and PAN in 2005–06 and game 406 in the 2025–26 Final Four.

  `comparisons/TeamPairHeader.jsx:25` · `$impeccable clarify F6 (Group and phase labels) from .impeccable/plan-2.md`

### P2 · Minor · 16

<a id="f7"></a>

- [x] **F7 · Home side and venue** — The listed home side is called the host and drives venue advice. Verify the venue or say “Listed home team” and omit the advice.

  `comparisons/CompareFixtures.jsx:150`, `CompareTeamOverview.jsx:229` · `$impeccable clarify F7 (Home side and venue) from .impeccable/plan-2.md`

<a id="f8"></a>

- [x] **F8 · Corrected standings** — The 2021–22 correction is absent on direct Standings visits. Explain the three exclusions and 28 counted games beside the table.

  `season/SeasonLayout.jsx:210`, `lib/seasonFormat.js:30` · `$impeccable clarify F8 (Corrected standings) from .impeccable/plan-2.md`

<a id="f9"></a>

- [x] **F9 · Championship labels** — The championship becomes “Round 47”. Show “Final Four · Championship game” when known and retain the round.

  `games/MatchupHeader.jsx:124`, `comparisons/CompareFixtures.jsx:149` · `$impeccable clarify F9 (Championship labels) from .impeccable/plan-2.md`

<a id="f10"></a>

- [x] **F10 · Record eligibility** — “23 of 34” reads as universal. The 38-game minimum is 26. Explain two thirds rounded up, historical Top 16 inclusion and each season’s minimum.

  `records/RecordsPage.jsx:26` · `$impeccable clarify F10 (Record eligibility) from .impeccable/plan-2.md`

<a id="f11"></a>

- [x] **F11 · Shareable profile tabs** — Advanced tabs disappear on reload or share. Persist section and scope as Game and Compare do.

  `teams/TeamPage.jsx:544`, `players/PlayerPage.jsx:55` · `$impeccable harden F11 (Shareable profile tabs) from .impeccable/plan-2.md`

<a id="f12"></a>

- [x] **F12 · Metric definitions** — Matchup terms use hover-only titles. Reuse the tappable, keyboard-accessible Statistics definitions.

  `comparisons/CompareTeamOverview.jsx:66` · `$impeccable adapt F12 (Metric definitions) from .impeccable/plan-2.md`

<a id="f13"></a>

- [x] **F13 · Phone box scores** — Basic box-score totals are separated on phones. Lead with MIN, PTS, REB, AST and keep player names fixed.

  `games/GameDetailPage.jsx:207` · `$impeccable adapt F13 (Phone box scores) from .impeccable/plan-2.md`

<a id="f15"></a>

- [x] **F15 · Game not found** — “Game not found” leaves recovery to the header. Name the season and link directly to its Games list.

  `games/GameDetailPage.jsx:659` · `$impeccable clarify F15 (Game not found) from .impeccable/plan-2.md`

<a id="f16"></a>

- [x] **F16 · Player list history** — Back clears search, filters and paging. Restore list state from the address or history entry.

  `players/PlayersPage.jsx:85` · `$impeccable harden F16 (Player list history) from .impeccable/plan-2.md`

<a id="f17"></a>

- [x] **F17 · Accessible tab panels** — Focus lands on an unnamed tab panel, confirmed in Box score. Use unique tab IDs and label each panel from its selected tab.

  `lib/TabStrip.jsx:103` · `$impeccable harden F17 (Accessible tab panels) from .impeccable/plan-2.md`

<a id="f18"></a>

- [x] **F18 · Mismatched game links** — An edited OLY–PAN link with `game=406` attaches an OLY–MAD game. Verify both clubs before showing game context.

  `comparisons/CompareFixtures.jsx:140` · `$impeccable harden F18 (Mismatched game links) from .impeccable/plan-2.md`

<a id="f19"></a>

- [x] **F19 · Duplicate team links** — An edited link opens OLY versus itself. Keep one selection and request a different opponent.

  `comparisons/ComparisonsPage.jsx:463` · `$impeccable harden F19 (Duplicate team links) from .impeccable/plan-2.md`

<a id="f20"></a>

- [x] **F20 · Unknown team links** — An unknown team code silently empties its slot. Identify the missing club and preserve the valid pick.

  `comparisons/ComparisonsPage.jsx:357` · `$impeccable harden F20 (Unknown team links) from .impeccable/plan-2.md`

<a id="f21"></a>

- [x] **F21 · Unknown phase links** — `phase=XYZ` silently shows regular-season data. Explain the fallback and align the address with the displayed phase.

  `lib/usePhaseParam.js:9` · `$impeccable harden F21 (Unknown phase links) from .impeccable/plan-2.md`

<a id="f22"></a>

- [x] **F22 · Inactive tab contrast** — Inactive light-theme tabs use 50% text, roughly 3.3:1 on the sampled pale background. Increase contrast and keep the active underline.

  `index.css:1895`, `lib/TabStrip.jsx` · `$impeccable colorize F22 (Inactive tab contrast) from .impeccable/plan-2.md`

<a id="f23"></a>

- [x] **F23 · Comparison heading levels** — Peer sections jump from H1 to H3. Use H2 for the main panels.

  `comparisons/CompareTeamOverview.jsx:35` · `$impeccable polish F23 (Comparison heading levels) from .impeccable/plan-2.md`

### P3 · Polish · 7

<a id="f14"></a>

- [x] **F14 · Missing portraits** — A failed portrait leaves a 144×180 silhouette above the name. Use compact initials or the shirt number on failure.

  `players/PlayerHero.jsx:79` · `$impeccable adapt F14 (Missing portraits) from .impeccable/plan-2.md`

<a id="f24"></a>

- [x] **F24 · Head-to-head label** — Mobile “HEAD-TO-HEAD” shrinks to 9.6px. Use the 12px label style or omit it.

  `comparisons/TeamPairHeader.jsx:55` · `$impeccable typeset F24 (Head-to-head label) from .impeccable/plan-2.md`

<a id="f25"></a>

- [x] **F25 · Scorer note** — The scorer note leaves “game.” alone. Use “Top three scorers per team by points per game”.

  `comparisons/CompareTeamOverview.jsx:300` · `$impeccable clarify F25 (Scorer note) from .impeccable/plan-2.md`

<a id="f26"></a>

- [x] **F26 · Officials’ names** — An official’s surname wraps alone. Prefer wrapping between people when each name fits.

  `games/MatchupHeader.jsx:163` · `$impeccable typeset F26 (Officials’ names) from .impeccable/plan-2.md`

<a id="f27"></a>

- [x] **F27 · Home standings title** — “Standings” and “League table” repeat the same cue. Keep the clearer single heading.

  `dashboard/StandingsSnapshot.jsx:122` · `$impeccable distill F27 (Home standings title) from .impeccable/plan-2.md`

<a id="f28"></a>

- [ ] **F28 · Latest scores title** — “Results” repeats “Latest scores”. Keep “Latest scores” and its jump target.

  `dashboard/RecentResults.jsx:190` · `$impeccable distill F28 (Latest scores title) from .impeccable/plan-2.md`

<a id="f29"></a>

- [ ] **F29 · Standings title** — “Season” adds little above Standings. Remove it or use the selected phase.

  `standings/StandingsPage.jsx:172` · `$impeccable distill F29 (Standings title) from .impeccable/plan-2.md`
