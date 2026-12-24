import { published } from "./gameDay.js";
import { gameKey } from "./scores.js";

// Every game row in a response, with its season. Seasons, rounds, teams and players list `games`, a report has one
// `game`. The postseason `series`, the standings `results` (one per club) and a player's seasons group them.
function rows(data, season) {
  const list = [data, data?.game && [data.game], data?.games, data?.series, data?.results].find(Array.isArray) ?? [];
  return list.flatMap(item => Array.isArray(item?.games) ? rows(item, item.seasonCode ?? season)
    : item ? [[item, item.seasonCode ?? season]] : []);
}

function result(row) {
  const { played, status, gameStatus, localScore, roadScore, overtimes } = row;
  if (published(row)) return { played, status, gameStatus, localScore, roadScore, overtimes };
  // Series and standings rows have no status. They only carry a score once it is official.
  if (played !== undefined || status !== undefined) return null;
  const score = row.pointsFor == null ? [localScore, roadScore]
    : row.home ? [row.pointsFor, row.pointsAgainst] : [row.pointsAgainst, row.pointsFor];
  return score.some(points => points == null) ? null
    : { played: true, status: "completed", localScore: score[0], roadScore: score[1] };
}

/** The official results in a cached query, by live game key. Its second key part is the season, unless a row names its own. */
export function officialResults({ queryKey, state }) {
  const results = new Map();
  for (const [row, season] of rows(state.data, queryKey[1])) {
    const key = gameKey(season, row.gameCode);
    const official = key && result(row);
    if (official) results.set(key, official);
  }
  return results;
}
