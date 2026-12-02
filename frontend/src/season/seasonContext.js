import { toNumber } from "../lib/comparisonMath";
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
    numbers.pace = toNumber(row.leaguePace);
    numbers.offensiveRating = toNumber(row.leagueOffensiveRating);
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
    numbers.closeShare = percent(games.filter((game) => Math.abs(game.pointsFor - game.pointsAgainst) <= 5).length, games.length);
    // A game without both regulation scores could have gone either way, so the overtime figures need every game's.
    const regulationKnown = games.every((game) => game.regulationPointsFor != null && game.regulationPointsAgainst != null);
    const overtime = regulationKnown ? games.filter((game) => Number(game.regulationPointsFor) === Number(game.regulationPointsAgainst)).length : null;
    numbers.overtimeShare = overtime == null ? null : percent(overtime, games.length);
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
// are left out, and so are clubs without both ratings. `average` is the league's offensive rating, which is also its average
// defensive rating, else the clubs' mean; null when neither is known. Missing wins stay null, so they never count as zero.
export function landscapeClubs(advanced, standings) {
  const table = new Map((standings ?? []).map((entry) => [entry.clubCode, entry]));
  const clubs = (advanced?.standings ?? [])
    .filter((row) => table.has(row.clubCode) && toNumber(row.offensiveRating) != null && toNumber(row.defensiveRating) != null)
    .map((row) => {
      const entry = table.get(row.clubCode);
      const offensiveRating = toNumber(row.offensiveRating);
      const defensiveRating = toNumber(row.defensiveRating);
      return {
        clubCode: row.clubCode,
        name: entry.clubName ?? row.clubName,
        tvCode: entry.clubTvCode ?? row.clubCode,
        crestUrl: entry.crestUrl ?? null,
        offensiveRating,
        defensiveRating,
        netRating: offensiveRating - defensiveRating,
        wins: toNumber(row.wins),
        losses: toNumber(row.losses),
        pythagoreanWins: toNumber(row.pythagoreanWins),
      };
    });
  const leagueAverage = toNumber(advanced?.standings?.[0]?.leagueOffensiveRating);
  const clubAverage = clubs.length > 0 ? clubs.reduce((total, club) => total + club.offensiveRating, 0) / clubs.length : null;
  return { clubs, average: leagueAverage ?? clubAverage };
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

// Last season's Regular Season averages for the scoring chart's reference line, from its results (each game counted once): points
// per team, the winning margin and the share of games won at home (as a percentage). Null without results.
export function trendReferences(results) {
  const seen = new Map();
  for (const club of results?.results ?? []) {
    for (const game of club.games ?? []) {
      if (game.pointsFor == null || game.pointsAgainst == null || seen.has(game.gameCode)) continue;
      seen.set(game.gameCode, game);
    }
  }
  const games = [...seen.values()];
  if (games.length === 0) return null;
  const homeWins = games.filter((game) => (game.home ? game.pointsFor > game.pointsAgainst : game.pointsAgainst > game.pointsFor)).length;
  return {
    points: games.reduce((total, game) => total + game.pointsFor + game.pointsAgainst, 0) / (games.length * 2),
    margin: games.reduce((total, game) => total + Math.abs(game.pointsFor - game.pointsAgainst), 0) / games.length,
    home: (100 * homeWins) / games.length,
  };
}

// The season's runs, from its played games in date order (all phases; forfeits count, as in the standings): the longest winning
// and losing runs, the best home and road winning runs and, while the season runs, the longest current winning and losing runs.
// Each is { team, length, from, to } or null; a tie goes to the run that ended latest.
export function seasonStreaks(playedGames, { inProgress = false } = {}) {
  const byClub = new Map();
  const games = playedGames
    .filter((game) => game.localScore != null && game.roadScore != null && game.localScore !== game.roadScore && game.localTeam?.clubCode && game.roadTeam?.clubCode)
    .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
  for (const game of games) {
    for (const [team, home] of [[game.localTeam, true], [game.roadTeam, false]]) {
      if (!byClub.has(team.clubCode)) byClub.set(team.clubCode, { team, results: [] });
      const won = home ? game.localScore > game.roadScore : game.roadScore > game.localScore;
      byClub.get(team.clubCode).results.push({ won, home, at: game.scheduledAt });
    }
  }

  // The longest run of results that pass `keep` (and break on the others) in one club's list.
  function longestRun(results, keep) {
    let best = null;
    let start = null;
    let length = 0;
    for (const result of results) {
      if (keep(result)) {
        if (length === 0) start = result.at;
        length += 1;
        if (!best || length >= best.length) best = { length, from: start, to: result.at };
      } else {
        length = 0;
      }
    }
    return best;
  }
  function currentRun(results, won) {
    let length = 0;
    for (let index = results.length - 1; index >= 0 && results[index].won === won; index -= 1) length += 1;
    return length > 0 ? { length, from: results[results.length - length].at, to: results.at(-1).at } : null;
  }
  function best(run) {
    let top = null;
    for (const { team, results } of byClub.values()) {
      const found = run(results);
      if (found && (!top || found.length > top.length || (found.length === top.length && String(found.to) > String(top.to)))) top = { team, ...found };
    }
    return top;
  }

  return {
    winning: best((results) => longestRun(results, (result) => result.won)),
    losing: best((results) => longestRun(results, (result) => !result.won)),
    home: best((results) => longestRun(results.filter((result) => result.home), (result) => result.won)),
    road: best((results) => longestRun(results.filter((result) => !result.home), (result) => result.won)),
    hot: inProgress ? best((results) => currentRun(results, true)) : null,
    cold: inProgress ? best((results) => currentRun(results, false)) : null,
  };
}
