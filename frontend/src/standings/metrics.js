import { decimal, sign, pct } from "./standingsData";

export const fields = {
  netRating: ["Net", "Net rating", "Point differential per 100 possessions.", "signed"],
  offensiveRating: ["Off", "Offensive rating", "Points scored per 100 possessions."],
  defensiveRating: ["Def", "Defensive rating", "Points allowed per 100 possessions.", "lower"],
  mov: ["Margin", "Average margin", "Average final point difference per game, including overtime.", "signed"],
  pace: ["Pace", "Pace", "Estimated possessions per 40 minutes. Faster is a style of play.", "neutral"],
  wins: ["Wins", "Wins", "Games won in this selection.", "int"],
  pythagoreanWins: ["Exp W", "Expected wins", "Wins estimated from points scored and allowed."],
  gap: [
    "W gap",
    "Wins above expected",
    "Actual wins minus expected wins. Positive means more wins than the scoring margin suggests.",
    "signed",
  ],
  relativeOffensiveRating: ["Rel off", "Relative offense", "Offensive rating minus league average.", "signed"],
  relativeDefensiveRating: [
    "Rel def",
    "Relative defense",
    "Defensive rating minus league average. Negative means fewer points allowed.",
    "signed lower",
  ],
  relativePace: ["Rel pace", "Relative pace", "Possessions per 40 minutes above or below league average.", "signed neutral"],
  efgPct: ["eFG%", "Effective field goal percentage", "Shooting percentage with an extra half make credited for every made three.", "pct"],
  tovPct: ["TOV%", "Turnover rate", "Share of possessions lost to turnovers.", "pct lower"],
  orbPct: ["ORB%", "Offensive rebound rate", "Share of available rebounds grabbed on offense.", "pct"],
  ftRate: ["FT rate", "Free throw rate", "Free throws made per 100 field goal attempts.", "pct"],
  oppEfgPct: ["Opp eFG%", "Opponent effective field goal percentage", "Effective shooting percentage allowed.", "pct lower"],
  oppTovPct: ["Opp TOV%", "Opponent turnover rate", "Share of opponent possessions lost to turnovers.", "pct"],
  drbPct: ["DRB%", "Defensive rebound rate", "Share of available rebounds grabbed on defense.", "pct"],
  oppFtRate: ["Opp FT", "Opponent free throw rate", "Opponent free throws made per 100 field goal attempts.", "pct lower"],
  trueShootingPct: ["TS%", "True shooting percentage", "Scoring efficiency from twos, threes and free throws.", "pct"],
  assistRatio: ["AST%", "Assist ratio", "Share of made field goals assisted.", "pct neutral"],
  srs: ["SRS", "Simple rating system", "Average margin adjusted for the strength of opponents.", "signed"],
  sos: ["SOS", "Strength of schedule", "Average rating of the opponents faced. Higher means a tougher schedule.", "signed neutral"],
  sov: ["SOV", "Strength of victory", "Average rating of teams beaten.", "signed neutral"],
  adjNetRating: ["Adj net", "Adjusted net rating", "Difference per 100 possessions after adjusting for opponents.", "signed"],
  adjOffensiveRating: ["Adj off", "Adjusted offense", "Offensive rating adjusted for opposing defenses."],
  adjDefensiveRating: ["Adj def", "Adjusted defense", "Defensive rating adjusted for opposing offenses.", "lower"],
};
export const splits = { home: "Home", away: "Away", last5: "Last five", last10: "Last ten" };
for (const [key, label] of Object.entries(splits)) {
  fields[key + "NetRating"] = [label, label + " net rating", "Point difference per 100 possessions for this set of games.", "signed"];
}
export const columns = {
  overview: ["netRating", "offensiveRating", "defensiveRating", "pace", "mov", "wins", "pythagoreanWins", "gap"],
  ratings: [
    "netRating",
    "offensiveRating",
    "defensiveRating",
    "relativeOffensiveRating",
    "relativeDefensiveRating",
    "pace",
    "relativePace",
  ],
  factors: ["efgPct", "tovPct", "orbPct", "ftRate", "oppEfgPct", "oppTovPct", "drbPct", "oppFtRate", "trueShootingPct", "assistRatio"],
  schedule: ["srs", "sos", "sov", "adjNetRating", "adjOffensiveRating", "adjDefensiveRating", "mov"],
  splits: [...Object.keys(splits).map((k) => k + "NetRating"), "netRating"],
  explained: Object.keys(fields),
};
export const lower = (k) => fields[k][3]?.includes("lower");
// Whether a value on the given side of zero (or of the median) is a weakness. Pace and schedule strength have no good side.
export const weak = (k, side) => !fields[k][3]?.includes("neutral") && (lower(k) ? side > 0 : side < 0);
export const show = (r, k) => {
  const n = r[k],
    fmt = fields[k][3] || "";
  if (n == null) return "—";
  if (fmt === "int") return n;
  if (fmt.includes("signed")) return sign(Math.round(n * 10) / 10, 1);
  return fmt.includes("pct") ? pct(n) : decimal(n);
};

// Equal values share a rank even when the table order is reversed.
export const position = (r, rows, k) =>
  r[k] == null ? "—" : 1 + rows.filter((t) => t[k] != null && (lower(k) ? t[k] < r[k] : t[k] > r[k])).length;

const groups = {
  overview: {
    efficiency: ["Efficiency", ["netRating", "offensiveRating", "defensiveRating", "pace", "mov"]],
    results: ["Results", ["wins", "pythagoreanWins", "gap", "mov", "netRating"]],
  },
  ratings: {
    raw: ["Ratings & pace", ["netRating", "offensiveRating", "defensiveRating", "pace"]],
    relative: ["Relative to league", ["relativeOffensiveRating", "relativeDefensiveRating", "relativePace", "netRating"]],
  },
  factors: {
    offense: ["Offense", ["efgPct", "tovPct", "orbPct", "ftRate", "trueShootingPct", "assistRatio"]],
    defense: ["Defense", ["oppEfgPct", "oppTovPct", "drbPct", "oppFtRate"]],
  },
  schedule: {
    strength: ["Opponents", ["srs", "sos", "sov", "mov"]],
    adjusted: ["Adjusted ratings", ["adjNetRating", "adjOffensiveRating", "adjDefensiveRating", "netRating"]],
  },
  splits: { location: ["All splits", columns.splits] },
};

// The column set and sorted metric that the address selects in a table section.
export function tableColumns(section, p) {
  const sets = groups[section];
  const group = Object.hasOwn(sets, p.set) ? p.set : Object.keys(sets)[0];
  const keys = sets[group][1];
  return { sets, group, keys, metric: keys.includes(p.metric) ? p.metric : keys[0] };
}

// Explained opens on the metric the table was sorted by, and going back keeps it where the section has that column.
export function carryMetric(from, to, p) {
  if (to === "explained") return { metric: from === to ? p.metric : tableColumns(from, p).metric, set: null };
  const set = from === "explained" && Object.keys(groups[to]).find((id) => groups[to][id][1].includes(p.metric));
  return set ? { metric: p.metric, set } : { metric: null, set: null };
}
