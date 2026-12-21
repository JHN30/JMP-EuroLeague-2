# JMP EuroLeague design critique

21 December 2026 | Independent design and detector reviews of `frontend/src`

This report records the original recommendations. See the [improvement plan](plan.md) for the agreed decisions and current checklist.

**26/40 · Acceptable.** The strongest part of the app is how it explains a game. The biggest problem is that a fan can follow a link to compare two players and still be looking at the teams. **Fix comparison and season navigation first.** Then make recent scores and tip-off times easier to find on phones.

## Design specificity

The app feels built for EuroLeague fans. The quarter scores, scoring runs, form indicators and historical competition stages give it a clear identity. A fan can see that Virtus beat Barcelona 106-97, then use the score-flow chart to understand how much of the game Virtus controlled. That sequence is worth preserving.

The independent reviews agreed on the small tip-off times. Measuring them revealed a contrast problem in both themes. The browser detector also identified low-contrast rank and stat highlights. It couldn’t identify the most consequential problems, which only appear when moving between views.

## Design health

| # | Heuristic | Score | What earns the next point |
|---|---|---:|---|
| 1 | Visibility of system status | 2/4 | Show the requested pair and active season. F1, F4 → 3 |
| 2 | Match with the real world | 3/4 | Use recognizable club names and identify the ranking basis. F5, F12 → 4 |
| 3 | User control and freedom | 2/4 | Restore the picker and analysis tab through navigation. F8, F9 → 3 |
| 4 | Consistency and standards | 3/4 | Align links, back labels and form indicators. F1, F10, F14 → 4 |
| 5 | Error prevention | 3/4 | Prevent wrong-pair, wrong-game and wrong-rank readings. F1, F12, F19 → 4 |
| 6 | Recognition rather than recall | 2/4 | Keep the pair, season and player identities visible. F3-F6 → 3 |
| 7 | Flexibility and efficiency | 2/4 | Shorten the paths to scores and comparisons. F2, F3, F7 → 3 |
| 8 | Aesthetic and minimalist design | 3/4 | Give scores, times and table rows priority. F2, F11, F13, F15 → 4 |
| 9 | Error recovery | 3/4 | Explain unresolved players and offer a next step. F16 → 4 |
| 10 | Help and documentation | 3/4 | Reveal metric help and explain advanced ranking. F12, F17 → 4 |

## What’s working

- **Upcoming game → Compare** carries both clubs and the fixture into the comparison. The season statistics include league positions and explain how to read the bars.
- **Completed games** make the score, quarter breakdown and individual performances easy to connect. Keep the compact score typography and the score-flow chart.
- **Historical seasons** reflect their actual formats. The 2000-01 standings have groups, and 2025-26 exposes Play-In, Playoffs and Final Four. Historical Home correctly omits Live.

## Priority Issues

1. **F1 · P1 - A player comparison can show the wrong subjects.** From Beşiktaş-Fenerbahçe, choosing Lonnie Walker IV and Talen Horton Tucker changes the address to the players but leaves the clubs onscreen. This happened from both Top scorers and Rosters. Reloading shows the players. Make the URL and visible selection agree on click, Back, Forward and reload. `$impeccable harden`
2. **F19 · P1 - Switching seasons can silently change the game.** On Barcelona-Virtus, changing from 2026-27 to 2025-26 opened Monaco-Real Madrid. Both games happen to be number 178. A game number only identifies a game within its season. Route to the chosen season’s Games list or explicitly offer meetings between the same clubs. `$impeccable harden`
3. **F2 · P1 - Recent scores are buried on mobile Home.** At 390×844, Latest scores began around 1,900px down, after five upcoming fixtures and a 20-team table. Show a recent final beside the next fixture or add direct links to Scores and Standings in the round header. `$impeccable layout`
4. **F3 · P1 - The shortcut to season comparison disappears after the game.** The completed game’s Team comparison tab covers that game. A fan who wants the same clubs’ season numbers must start over in Compare. Add “Compare these teams this season” with both clubs, phase and a route back to the result. `$impeccable shape`
5. **F13 · P1 - The most important schedule detail is hard to read.** Tip-off text is 9.6px at 70% opacity. Measured contrast was about 2.4-2.5:1 in light mode and 3.2-3.3:1 in dark. Use at least 12px, remove the extra fading and verify 4.5:1 against both ordinary and featured cards. `$impeccable typeset`

**Also major, F4.** On mobile, archived Standings says “SEASON” without a year. The selected season is inside the menu. Put the year in the sticky header so fans can still see it when they scroll through a long table.

## Cognitive load and emotional journey

**High load across the full path, with four of eight checks failing.** The weak areas are grouping long sequences into manageable steps, limiting simultaneous choices, reducing what fans must remember and revealing detail progressively. Within individual panels, the hierarchy and grouping generally work.

The current navigation has 11 destinations, historical navigation has 10, the fixture grid offers 10 games, and a completed game has seven tabs. The number of choices becomes a problem when a phone hides the last three tabs or puts custom player selection after ten suggested matchups and four categories.

The opening round status quickly answers when play resumes. The high point is seeing how a finished game unfolded. The low point is choosing two named players and getting no visible change. A correct-looking address makes that failure especially confusing.

## Who feels the friction

| Fan or reviewer | Where the experience breaks |
|---|---|
| Casey, checking scores on a phone | Upcoming fixtures and standings consume more than two screens before the latest results. |
| Mila, following a matchup | The finished game loses the season comparison shortcut, then the named player link leaves the clubs visible. |
| Alex, comparing advanced stats | Custom selection sits below suggestions. Reloading loses the analysis tab. |
| Sam, using a keyboard or magnification | Keyboard tabs and the skip link help. Tiny times, color-only form marks and unmarked definitions still slow the scan. |
| Nikola, checking historical data | The mobile year is hidden, Advanced changes the meaning of rank, and the season selector can substitute another fixture. |

## All Findings

**25 findings · 0 blocking · 6 major · 16 minor · 3 polish.** H refers to the heuristic number above.

| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 1,4,5 | Compare overview and Rosters | Player URL still shows teams | Synchronize pair and view with navigation |
| F2 | P1 | 7,8 | Mobile Home | Latest scores start around 1,900px down | Surface a final or add direct jumps |
| F3 | P1 | 6,7 | Completed game | Season Compare loses the clubs | Add a prefilled season comparison |
| F4 | P1 | 1,6 | Mobile Standings and Compare | Active year hidden in menu | Show season in sticky bar |
| F5 | P2 | 2,6 | Match cards and game heading | Codes such as BJK and FBT require decoding when crests are absent | Use short club names where space permits |
| F6 | P2 | 6 | Mobile box score | Swiping can leave only jersey numbers | Keep a surname or selected-player label visible |
| F7 | P2 | 7 | Compare picker | Custom team and player controls start below suggestions | Move them up or add a jump |
| F8 | P2 | 3 | Compare history | Back can skip the picker | Add history when opening a pair |
| F9 | P2 | 3 | Game and Compare tabs | Reload and shared links lose the analysis tab | Store the tab in the URL |
| F10 | P2 | 4 | Home form bars | Visible results rely on red and green | Add W/L or distinct shapes and order |
| F11 | P2 | 8 | Phone Standings | Five highlights leave little room for ranked rows | Lead with the table and compact cutoff summary |
| F12 | P2 | 2,5,10 | Advanced Standings | Official rank and net-rating order both use # | Label the ranking basis above the table |
| F13 | P1 | 8 | Upcoming games | Small, faded tip-off times | Increase size and contrast in both themes |
| F14 | P2 | 4 | Compare back links | “Games” can mean the picker and “← Compare” can lead to a game | Name the actual destination |
| F15 | P3 | 8 | Finished-season Home | Upcoming games repeats “Season finished” | Omit the empty panel after confirmed completion |
| F16 | P2 | 9 | Shared player link | An unknown player silently returns to suggestions | Explain which selection failed and retain the valid player |
| F17 | P2 | 10 | Metric labels | Tap definitions lack a visible cue | Mark defined labels or add a short hint |
| F18 | P2 | 6 | Mobile game tabs | Team comparison, Shooting and Play-by-play sit beyond the visible strip | Show an overflow cue or second row |
| F19 | P1 | 5 | Game season selector | Reuses a season-specific game number | Open the Games list or identify meetings by club pair |
| F20 | P2 | 8 | Home and Standings | Functional labels often measure 10-11px | Raise key labels to 12px and recheck fit |
| F21 | P2 | 8 | First-place badge | Gold numeral measures about 3.2:1 on its light tint | Darken the light-theme numeral |
| F22 | P2 | 8 | Game comparison | “Lower is better” is 9.6px | Increase the hint size |
| F23 | P2 | 8 | Highlighted game stats | Some values measure 4.3:1 | Strengthen foreground on the tinted fill |
| F24 | P3 | 4 | Orange text on light panels | “Top game” and some awards fall just below 4.5:1 | Adjust text emphasis on those fills |
| F25 | P3 | 8 | Compare picker | “ANY TWO TEAMS” repeats the heading | Remove the redundant label |

## Evidence and smaller observations

The source detector scanned `frontend/src` and flagged the side border on an Advanced Standings worked example and the error panel’s top border. Both communicate useful structure. I’d leave them alone. Browser checks logged 317 repeated flags across ten views, including the same components at different sizes. A striped small-sample indicator and a player leading multiple categories are valid uses, so I excluded those warnings.

The design review covered 390×844 and 1440×900. The browser detector checked Home, Standings, Compare, historical Home and Barcelona-Virtus at 390×844 and 1440×960. I separately verified the wrong-game season switch, both themes’ time contrast, and the Rosters link. Some local images were unavailable, so the findings about names describe the fallback experience. The separate live broadcast app was excluded.

## Decisions worth making

Should Home give the latest final as much space as the next fixture? When a fan changes seasons from a game, should the app open that season’s schedule or look for the same two clubs? Those decisions affect the next design pass more than changing the palette or typography throughout the site.
