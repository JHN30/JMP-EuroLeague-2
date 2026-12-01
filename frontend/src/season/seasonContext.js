import { seasonSlug } from "../lib/seasonSlug";

// The Overview's season-in-context figures: the league's Regular Season numbers against last season's, each club's ratings for
// the team landscape, the clubs whose wins most beat or trail their points, and the biggest movers since last season. Every
// builder takes the API responses as they are and returns null (or an empty list) for what they cannot say.

const LIST_SIZE = 3;

// Last season's address ("2024" for "2025"), or null when the archive does not hold it (the first season).
export function previousSeason(seasons, seasonCode) {
  const year = Number(seasonSlug(seasonCode));
  if (!Number.isFinite(year)) return null;
  return seasons.some((season) => season.startYear === year - 1) ? String(year - 1) : null;
}

const ratio = (part, whole) => (whole > 0 ? part / whole : null);
const percent = (part, whole) => (whole > 0 ? (100 * part) / whole : null);

// The league's figures from the league team totals, the advanced standings and the Regular Season's results (each game counted
// once, from either club's side). A figure without its source is null.
export function leagueNumbers({ teamStats, advanced, results }) {
  const numbers = {};
  const teams = teamStats?.teams ?? [];
  if (teams.length > 0) {
    const sum = (key) => teams.reduce((total, team) => total + (Number(team.own?.[key]) || 0), 0);
    const games = teams.reduce((total, team) => total + (Number(team.gamesPlayed) || 0), 0);
    const shots = sum("fieldGoalsAttemptedTotal");
    numbers.pointsPerGame = ratio(sum("points"), games);
    numbers.threeShare = percent(sum("fieldGoalsAttempted3"), shots);
    numbers.threePct = percent(sum("fieldGoalsMade3"), sum("fieldGoalsAttempted3"));
    numbers.freeThrowRate = percent(sum("freeThrowsAttempted"), shots);
  }
  const row = advanced?.standings?.[0];
  if (row) {
    numbers.pace = Number.isFinite(Number(row.leaguePace)) ? Number(row.leaguePace) : null;
    numbers.offensiveRating = Number.isFinite(Number(row.leagueOffensiveRating)) ? Number(row.leagueOffensiveRating) : null;
  }
  const seen = new Map();
  for (const club of results?.results ?? []) {
    for (const game of club.games ?? []) {
      if (game.pointsFor == null || game.pointsAgainst == null || seen.has(game.gameCode)) continue;
      seen.set(game.gameCode, game);
    }
  }
  if (seen.size > 0) {
    const games = [...seen.values()];
    const overtime = games.filter((game) => game.regulationPointsFor != null && game.regulationPointsFor === game.regulationPointsAgainst).length;
    numbers.closeShare = percent(games.filter((game) => Math.abs(game.pointsFor - game.pointsAgainst) <= 5).length, games.length);
    numbers.overtimeShare = percent(overtime, games.length);
    numbers.overtimeGames = overtime;
  }
  return Object.values(numbers).some((value) => value != null) ? numbers : null;
}

// The eight cards in order: the box-score figures first, then pace and rating, then how the games went.
export const NUMBER_CARDS = [
  { key: "pointsPerGame", label: "Points per game" },
  { key: "threeShare", label: "Three-point attempt share", percent: true },
  { key: "threePct", label: "Three-point %", percent: true },
  { key: "freeThrowRate", label: "Free-throw rate", percent: true },
  { key: "pace", label: "Pace" },
  { key: "offensiveRating", label: "Offensive rating" },
  { key: "closeShare", label: "Decided by 5 or fewer", percent: true },
  { key: "overtimeShare", label: "Went to overtime", percent: true },
];

// The clubs of the Regular Season table with their ratings, crest and code; clubs outside the table (the excluded clubs of 2021)
// are left out. `average` is the league's offensive rating, which is also its average defensive rating.
export function landscapeClubs(advanced, standings) {
  const table = new Map((standings ?? []).map((entry) => [entry.clubCode, entry]));
  const clubs = (advanced?.standings ?? [])
    .filter((row) => table.has(row.clubCode) && Number.isFinite(Number(row.offensiveRating)) && Number.isFinite(Number(row.defensiveRating)))
    .map((row) => {
      const entry = table.get(row.clubCode);
      return {
        clubCode: row.clubCode,
        name: entry.clubName ?? row.clubName,
        tvCode: entry.clubTvCode ?? row.clubCode,
        crestUrl: entry.crestUrl ?? null,
        offensiveRating: Number(row.offensiveRating),
        defensiveRating: Number(row.defensiveRating),
        netRating: Number(row.offensiveRating) - Number(row.defensiveRating),
        wins: Number(row.wins),
        losses: Number(row.losses),
        pythagoreanWins: Number(row.pythagoreanWins),
      };
    });
  const leagueAverage = Number(advanced?.standings?.[0]?.leagueOffensiveRating);
  const average = Number.isFinite(leagueAverage) ? leagueAverage : clubs.reduce((total, club) => total + club.offensiveRating, 0) / (clubs.length || 1);
  return { clubs, average };
}

// The clubs with the most wins above their Pythagorean wins, and the most below: three of each, or `size`.
export function luckLists(clubs, size = LIST_SIZE) {
  const rows = clubs
    .filter((club) => Number.isFinite(club.wins) && Number.isFinite(club.pythagoreanWins))
    .map((club) => ({ ...club, luck: club.wins - club.pythagoreanWins }));
  const sorted = [...rows].sort((a, b) => b.luck - a.luck);
  return {
    lucky: sorted.filter((row) => row.luck > 0).slice(0, size),
    unlucky: sorted.reverse().filter((row) => row.luck < 0).slice(0, size),
  };
}

// The three biggest climbs and falls from last season's place to this season's, among the clubs in both tables. Null when there
// is nothing to compare.
export function moverLists(standings, previousStandings) {
  const before = new Map((previousStandings ?? []).map((entry) => [entry.clubCode, entry.basic?.position]));
  const rows = (standings ?? [])
    .filter((entry) => entry.basic?.position != null && before.get(entry.clubCode) != null)
    .map((entry) => ({
      clubCode: entry.clubCode,
      name: entry.clubName,
      tvCode: entry.clubTvCode ?? entry.clubCode,
      crestUrl: entry.crestUrl ?? null,
      from: before.get(entry.clubCode),
      to: entry.basic.position,
      change: before.get(entry.clubCode) - entry.basic.position,
    }));
  if (rows.length === 0) return null;
  return {
    risers: rows.filter((row) => row.change > 0).sort((a, b) => b.change - a.change || a.to - b.to).slice(0, LIST_SIZE),
    fallers: rows.filter((row) => row.change < 0).sort((a, b) => a.change - b.change || a.to - b.to).slice(0, LIST_SIZE),
  };
}
