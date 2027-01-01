export const header = { TeamA: "A", TeamB: "B", Live: true, Quarter: "3", GameTime: "25:30", ScoreA: 50, ScoreB: 45 };
const totals = Object.fromEntries(["Valuation", "Points", "TotalRebounds", "OffensiveRebounds", "DefensiveRebounds", "Assistances",
  "Steals", "BlocksFavour", "BlocksAgainst", "Turnovers", "FoulsCommited", "FoulsReceived", "FieldGoalsMade2",
  "FieldGoalsAttempted2", "FieldGoalsMade3", "FieldGoalsAttempted3", "FreeThrowsMade", "FreeThrowsAttempted"].map(k => [k, 0]));
export const team = { PlayersStats: [], totr: totals };
export const bodies = {
  header, boxscore: { Stats: [team, team] },
  playbyplay: { ActualQuarter: 3, Live: true, ThirdQuarter: [{ NUMBEROFPLAY: 1, PLAYTYPE: "2FGM", PLAYINFO: "basket" }] },
  points: { Rows: [] }, evolution: { MinutesList: [], PointsList: [] },
  comparison: { maxLeadA: 5, maxLeadB: 2, PointsBenchA: 0, PointsBenchB: 2, OffensiveReboundsA: 0, OffensiveReboundsB: 1,
    AssistsStartersA: 0, AssistsBenchA: 1, AssistsStartersB: 2, AssistsBenchB: 3 },
  shootinggraphic: { FastbreakPointsA: 2, FastbreakPointsB: 2, TurnoversPointsA: 0, TurnoversPointsB: 4,
    SecondChancePointsA: 2, SecondChancePointsB: 1 },
};

// Every feed of a finished game, agreeing with its result as the recorded finals do.
export function finalFeeds(home: number, away: number, minutes = 40) {
  const score = [home, away];
  const overtime = minutes > 40;
  const last = { NUMBEROFPLAY: 900, PLAYTYPE: "2FGM", MINUTE: minutes, CODETEAM: "A", POINTS_A: home, POINTS_B: away };
  const end = { NUMBEROFPLAY: 901, PLAYTYPE: "EG", MINUTE: minutes + 1, MARKERTIME: "00:00" };
  return {
    header: { ...header, Live: false, Quarter: "", GameTime: `${minutes}:00`, RemainingPartialTime: "00:00", ScoreA: home, ScoreB: away },
    boxscore: { Stats: score.map((Points, i) => ({ Team: "AB"[i], totr: { ...totals, Points },
      PlayersStats: [{ ...totals, Player_ID: "P" + i, Points, Minutes: `${minutes}:00` }] })) },
    playbyplay: { ActualQuarter: overtime ? 5 : 4, Live: false, FirstQuarter: [], SecondQuarter: [], ThirdQuarter: [],
      ...(overtime ? { ForthQuarter: [], ExtraTime: [last, end] } : { ForthQuarter: [last, end] }) },
    points: { Rows: score.map((POINTS, i) => ({ NUM_ANOT: i + 1, ID_ACTION: "2FGM", TEAM: "AB"[i], MINUTE: minutes, POINTS })) },
    evolution: { MinutesList: [0, minutes], PointsList: score.map(n => [0, n]) },
    comparison: { ...bodies.comparison, maxLeadA: home },
    shootinggraphic: bodies.shootinggraphic,
  };
}
