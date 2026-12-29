import { displayName } from "../lib/playerName";
import { formatAdvancedValue } from "../leaders/leaderData";
import { playedForOtherClubs } from "../teams/teamRosterStats";
import { playerPath } from "../lib/pagePaths";
import { toNumber } from "../lib/number";

export const POSITIONS = ["Guards", "Forwards", "Centers"];
export const GAME_COLUMNS = [
  { key: "games", label: "GP", tip: "Games played" },
  { key: "minutes", label: "MIN", tip: "Minutes" },
  { key: "points", label: "PTS", tip: "Points" },
  { key: "rebounds", label: "REB", tip: "Rebounds" },
  { key: "assists", label: "AST", tip: "Assists" },
  { key: "pir", label: "PIR", tip: "Performance Index Rating" },
];

export const IMPACT_COLUMNS = [
  { key: "per", label: "PER", format: "decimal", tip: "Player efficiency rating, with a league average of 15" },
  { key: "winShares", label: "WS", format: "decimal2", tip: "Win Shares estimate a player’s contribution to team wins" },
  { key: "winSharesPer40", label: "WS/40", format: "decimal3", tip: "Win Shares per 40 minutes, about 0.100 is average" },
  { key: "usgPct", label: "USG%", format: "percent", tip: "Usage rate measures the share of the team's possessions that end with the player" },
  { key: "tsPct", label: "TS%", format: "percent", tip: "True shooting percentage" },
  { key: "pie", label: "PIE", format: "pie", tip: "Player impact estimate" },
];

export function formatStat(row, key) {
  const value = row?.[key];
  if (value == null) return "—";
  const impact = IMPACT_COLUMNS.find((column) => column.key === key);
  return impact ? formatAdvancedValue(impact, value) : value.toFixed(key === "games" ? 0 : 1);
}

export function sortedBy(rows, key, descending = true) {
  return [...rows].sort((a, b) => {
    if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
    return (descending ? b[key] - a[key] : a[key] - b[key]) || b.games - a.games;
  });
}

// One club's roster: each registered player with the season numbers, the biggest minutes first.
function buildRows(registrations, statsByPersonKey, entity, seasonCode, impact) {
  const advanced = new Map(impact.map((player) => [player.personKey, player]));
  return registrations
    .map((entry) => {
      const stats = statsByPersonKey.get(entry.player?.personKey);
      const traditional = stats?.traditional;
      const games = toNumber(traditional?.gamesPlayed) ?? 0;
      return {
        key: entry.player?.personKey ?? `${entry.dorsal}-${entry.player?.name}`,
        personKey: entry.player?.personKey,
        name: displayName(entry.player?.name),
        href: entry.player?.personKey ? playerPath(seasonCode, entry.player.personKey, entry.player.name) : null,
        multi: playedForOtherClubs(stats, entity.id),
        ...Object.fromEntries(IMPACT_COLUMNS.map(({ key }) => [key, toNumber(advanced.get(entry.player?.personKey)?.[key])])),
        dorsal: entry.dorsal,
        position: entry.positionName,
        country: entry.player?.countryCode,
        heightCm: toNumber(entry.player?.heightCm),
        weightKg: toNumber(entry.player?.weightKg),
        age: toNumber(stats?.playerAge),
        imageUrl: stats?.playerImageUrl,
        games,
        minutes: games > 0 ? toNumber(traditional?.minutesPlayed) : null,
        points: games > 0 ? toNumber(traditional?.pointsScored) : null,
        rebounds: games > 0 ? toNumber(traditional?.totalRebounds) : null,
        assists: games > 0 ? toNumber(traditional?.assists) : null,
        pir: games > 0 ? toNumber(traditional?.pir) : null,
      };
    })
    .map((row) => ({ ...row, totalMinutes: (row.minutes ?? 0) * row.games, totalPoints: (row.points ?? 0) * row.games }))
    .sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1) || a.dorsal - b.dorsal);
}

function average(values) {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length;
}

const sumOf = (rows, field) => rows.reduce((sum, row) => sum + row[field], 0);
// A part of the club's total as a percentage; null when the club has none of it yet.
const shareOf = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);

// `lastKeys` is the set of players registered with the club last season, or null when there is no last season to compare.
function summarize(rows, lastKeys) {
  const topScorers = rows
    .map((row) => row.points)
    .filter((value) => value !== null)
    .sort((a, b) => b - a)
    .slice(0, 3);
  const byTotal = [...rows].sort((a, b) => b.totalPoints - a.totalPoints);
  const points = sumOf(rows, "totalPoints");
  return {
    players: rows.length,
    played: rows.filter((row) => row.games > 0).length,
    age: average(rows.map((row) => row.age)),
    height: average(rows.map((row) => row.heightCm)),
    weight: average(rows.map((row) => row.weightKg)),
    nationalities: new Set(rows.map((row) => row.country).filter(Boolean)).size,
    topThree: topScorers.length === 0 ? null : topScorers.reduce((sum, value) => sum + value, 0),
    rotation: rows.filter((row) => (row.minutes ?? 0) >= 15).length,
    topShare: shareOf(byTotal[0]?.totalPoints ?? 0, points),
    topThreeShare: shareOf(sumOf(byTotal.slice(0, 3), "totalPoints"), points),
    doubleFigures: rows.filter((row) => (row.points ?? 0) >= 10).length,
    continuity: lastKeys ? shareOf(sumOf(rows.filter((row) => lastKeys.has(row.personKey)), "totalMinutes"), sumOf(rows, "totalMinutes")) : null,
  };
}

export function squad(entity, seasonCode, roster, stats, last, impact) {
  const rows = buildRows(roster.registrations ?? [], stats, entity, seasonCode, impact?.players ?? []);
  const lastKeys = last ? new Set(last.registrations.map((entry) => entry.player?.personKey).filter(Boolean)) : null;
  return {
    ...entity,
    code: entity.tvCode ?? entity.id,
    rows,
    played: rows.filter((row) => row.games > 0),
    profile: summarize(rows, lastKeys),
  };
}

export function positionGroup(club, position) {
  const rows = club.played.filter((row) => position === "All" || row.position + "s" === position);
  return {
    rows,
    count: rows.length,
    minutes: shareOf(sumOf(rows, "totalMinutes"), sumOf(club.played, "totalMinutes")),
    points: shareOf(sumOf(rows, "totalPoints"), sumOf(club.played, "totalPoints")),
    height: average(rows.map((row) => row.heightCm)),
    weight: average(rows.map((row) => row.weightKg)),
    age: average(rows.map((row) => row.age)),
  };
}
