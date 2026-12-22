import { formatCount, formatDate, formatDecimal, formatSeasonLabel, formatSignedDecimal } from "../lib/format";
import { displayName } from "../lib/playerName";
import { seasonSlug } from "../lib/seasonSlug";
import { gamePath, playerPath, teamPath } from "../lib/pagePaths";

// The four kinds of record, each answered by one route of the records API. `description` says what a record of that kind is; it sits under the
// page title. `club` is true when the holder is a club rather than a player.
export const FAMILIES = [
  { key: "player", label: "Player seasons", description: "The highest season totals by one player.", club: false },
  { key: "game", label: "Player games", description: "The best single games by one player.", club: false },
  { key: "team", label: "Team seasons", description: "The highest season totals by one club.", club: true },
  { key: "teamgame", label: "Team games", description: "The best single games by one club.", club: true },
];

export const GROUPS = [
  { key: "traditional", label: "Traditional" },
  { key: "advanced", label: "Advanced" },
];

// The metrics of the API's catalogue (backend/src/db/season-records.ts), by group. The server validates the key, and records-layout.spec.js loads
// every metric listed here against it.
const TRADITIONAL = [
  { key: "pointsScored", label: "Points" },
  { key: "totalRebounds", label: "Rebounds" },
  { key: "offensiveRebounds", label: "Offensive rebounds" },
  { key: "defensiveRebounds", label: "Defensive rebounds" },
  { key: "assists", label: "Assists" },
  { key: "steals", label: "Steals" },
  { key: "blocks", label: "Blocks" },
  { key: "twoPointersMade", label: "2-pointers made" },
  { key: "threePointersMade", label: "3-pointers made" },
  { key: "freeThrowsMade", label: "Free throws made" },
  { key: "pir", label: "PIR" },
];
const ORTG = { key: "offensiveRating", label: "Offensive rating" };
const DRTG = { key: "defensiveRating", label: "Defensive rating" };
const NET = { key: "netRating", label: "Net rating" };
const PACE = { key: "pace", label: "Pace" };
const EFG = { key: "effectiveFieldGoalPct", label: "Effective FG%" };
const TS = { key: "trueShootingPct", label: "True shooting %" };
const ADVANCED = {
  player: [
    { key: "per", label: "PER" },
    { key: "winShares", label: "Win Shares" },
    { key: "offensiveWinShares", label: "Offensive Win Shares" },
    { key: "defensiveWinShares", label: "Defensive Win Shares" },
    { key: "winSharesPer40", label: "Win Shares / 40" },
    TS,
    EFG,
    { key: "usagePct", label: "Usage %" },
    { key: "assistPct", label: "Assist %" },
    { key: "reboundPct", label: "Rebound %" },
    { key: "stealPct", label: "Steal %" },
    { key: "blockPct", label: "Block %" },
    { key: "gameScoreAverage", label: "Game Score average" },
    { key: "pie", label: "PIE" },
  ],
  game: [
    { key: "gameScore", label: "Game Score" },
    { key: "gamePer", label: "Game PER" },
  ],
  team: [
    ORTG,
    DRTG,
    NET,
    { key: "adjustedOffensiveRating", label: "Adjusted offensive rating" },
    { key: "adjustedDefensiveRating", label: "Adjusted defensive rating" },
    { key: "adjustedNetRating", label: "Adjusted net rating" },
    { key: "marginOfVictory", label: "Margin of victory" },
    { key: "srs", label: "Simple rating (SRS)" },
    PACE,
    EFG,
    { key: "opponentEffectiveFieldGoalPct", label: "Opponents' eFG%" },
    TS,
    { key: "turnoverPct", label: "Turnover %" },
    { key: "offensiveReboundPct", label: "Offensive rebound %" },
    { key: "defensiveReboundPct", label: "Defensive rebound %" },
    { key: "assistRatio", label: "Assist ratio" },
  ],
  teamgame: [ORTG, DRTG, NET, PACE, EFG, TS],
};

// How a value reads, by the reply's `format`: a total as a whole number, a rate with one decimal, a margin with its sign, a stored fraction
// as a percentage.
const VALUE_FORMATS = {
  count: formatCount,
  decimal: (value) => formatDecimal(value, 1),
  decimal3: (value) => formatDecimal(value, 3),
  signed: (value) => formatSignedDecimal(value, 1),
  percent: (value) => `${formatDecimal(value * 100, 1)}%`,
};

// A change in a record, with its sign ("+43", "-2.1", "+1.2%"); a margin's own sign would double it, so it reads as a plain decimal here.
function changeFormat(format) {
  const size = format === "signed" ? VALUE_FORMATS.decimal : VALUE_FORMATS[format];
  return (delta) => `${delta > 0 ? "+" : delta < 0 ? "-" : ""}${size(Math.abs(delta))}`;
}

export const DEFAULT_FAMILY = "player";
export const DEFAULT_METRIC = "pointsScored";

export const metricsOf = (family, group) => (group === "advanced" ? ADVANCED[family] : TRADITIONAL);

// Every metric a family offers, each with its group.
export const allMetrics = (family) => [
  ...TRADITIONAL.map((metric) => ({ ...metric, group: "traditional" })),
  ...ADVANCED[family].map((metric) => ({ ...metric, group: "advanced" })),
];

// Per game is offered for the season records of the traditional metrics: a single game is one game, and the advanced metrics are rates.
export const perGameAvailable = (family, group) => (family === "player" || family === "team") && group === "traditional";

// When the record was set: the season, with the day for a game.
export const whenText = (record) => (record.date ? `${record.season} · ${record.date}` : record.season);

// A value from the address, or the default when it is not one of the keys.
export function pickKey(entries, value, fallback) {
  return entries.some((entry) => entry.key === value) ? value : fallback;
}

// One record row as the page shows it. The picture of a player is the headshot (`portraitUrl`), of a club its crest (`crestUrl`); the second line is
// a player's club (with its crest beside it) or the opponent of a team game. A part the row does not have is null. `shortName` and
// `shortLine` are the same two with the club's TV code, for the places with little room (below sm). `format` is the reply's: how the values
// read, and `change` writes a difference between two of them. `holderKey` is the same for every row of one player or club.
export function describeRecord(family, format, row) {
  const slug = seasonSlug(row.seasonCode);
  const isClub = FAMILIES.find((entry) => entry.key === family)?.club ?? false;
  const clubName = row.clubName ?? null;
  const clubCode = row.clubTvCodes ?? row.clubTvCode ?? null;
  const opponent = row.opponentName ?? row.opponentTvCode ?? null;
  const write = VALUE_FORMATS[format];
  return {
    key: `${row.seasonCode}-${row.personKey ?? row.clubCode}-${row.gameCode ?? "season"}`,
    holderKey: row.personKey ?? row.clubCode ?? null,
    name: isClub ? (clubName ?? row.clubCode ?? "-") : displayName(row.playerName),
    to: isClub ? (row.clubCode ? teamPath(slug, { clubCode: row.clubCode, name: row.clubName }) : null) : row.personKey ? playerPath(slug, row.personKey, row.playerName) : null,
    isClub,
    portraitUrl: isClub ? null : (row.playerImageUrl ?? null),
    crestUrl: isClub ? (row.clubImageUrl ?? null) : null,
    line: isClub ? (opponent ? `vs ${opponent}` : null) : (clubName ?? clubCode),
    shortName: isClub ? (row.clubTvCode ?? row.clubCode ?? null) : null,
    shortLine: isClub ? (row.opponentTvCode ? `vs ${row.opponentTvCode}` : null) : clubCode,
    lineCrestUrl: isClub ? null : (row.clubImageUrl ?? null),
    seasonCode: row.seasonCode,
    season: formatSeasonLabel(row.seasonCode),
    minGames: row.minGames,
    date: row.scheduledAt ? formatDate(row.scheduledAt) : null,
    gameCode: row.gameCode ?? null,
    gameTo: row.gameCode ? gamePath(slug, { gameCode: row.gameCode }) : null,
    value: row.numericValue,
    valueText: write(row.numericValue),
    format: write,
    change: changeFormat(format),
  };
}

// Every season from the first code to the last. A code is a letter prefix and the season's starting year (E2000).
function seasonCodesBetween(first, last) {
  const [, prefix, from] = /^(\D*)(\d{4})$/.exec(first);
  const to = Number(/(\d{4})$/.exec(last)[1]);
  return Array.from({ length: to - Number(from) + 1 }, (_, index) => `${prefix}${Number(from) + index}`);
}

// One slot per season from the first season best to the last, oldest first: the season's best row (null for a season without one, so a gap
// stays a gap), the record as it stood after the season, and whether the season set it. `gain` is how far the season beat the record standing
// before it (null for the first record). A season's best is its last progression step whenever it has one, so the step's value is the bar's.
export function timelineSeasons(bySeason, progression) {
  if (bySeason.length === 0) return [];
  const best = new Map(bySeason.map((record) => [record.seasonCode, record]));
  const lastStep = new Map(progression.map((step) => [step.seasonCode, step]));
  let standing = null;
  return seasonCodesBetween(bySeason[0].seasonCode, bySeason.at(-1).seasonCode).map((seasonCode) => {
    const step = lastStep.get(seasonCode);
    const before = standing;
    if (step) standing = step.value;
    return {
      seasonCode,
      season: formatSeasonLabel(seasonCode),
      record: best.get(seasonCode) ?? null,
      standing,
      setRecord: Boolean(step),
      gain: step && before !== null ? step.value - before : null,
    };
  });
}
