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
