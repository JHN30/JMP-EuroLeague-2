import { groupLabel, groupStandings, isGroupedTable } from "../standings/standingsGroups";
import { ELIMINATION_STAGES, eliminationStageOf } from "../postseason/eliminationBracket";
import { finalFourKind } from "../postseason/groupedBracket";

// What each Phase story card says happened in its stage: a table's winner (or each group's), the clubs that came through the Play-In,
// the series results and the Final Four's final. Every builder returns null when its data is missing, so the card keeps its dates alone.

const MAX_SERIES_LINES = 4;

const hasScore = (game) => game.played && game.localScore != null && game.roadScore != null;
const pairKey = (a, b) => [a, b].sort().join("|");

function standingsTeam(entry) {
  return { clubCode: entry.clubCode, name: entry.clubName, tvCode: entry.clubTvCode, crestUrl: entry.crestUrl };
}

// The first-placed club of a table stage, or of each of its groups, and how far the stage has got while it is the current one.
export function tableResult(stage, standings, playedGames, isCurrent) {
  if (!standings?.length || !(stage.observed?.gamesPlayed > 0)) return null;
  const first = (rows) => rows.find((entry) => entry.basic?.position === 1);
  const grouped = isGroupedTable(standings);
  const leaders = grouped
    ? groupStandings(standings)
        .filter((group) => group.name !== null)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((group) => ({ label: groupLabel(group.name), entry: first(group.standings) }))
    : [{ label: "1st", entry: first(standings) }];
  const lines = leaders
    .filter((line) => line.entry)
    .map(({ label, entry }) => ({ label, team: standingsTeam(entry), won: entry.basic.gamesWon, lost: entry.basic.gamesLost }));
  if (lines.length === 0) return null;

  let progress = null;
  if (isCurrent) {
    const planned = stage.plannedGroups && stage.plannedClubsPerGroup && stage.gamesPerClub
      ? (stage.plannedGroups * stage.plannedClubsPerGroup * stage.gamesPerClub) / 2
      : null;
    const total = planned ?? stage.observed.gamesTotal;
    const rounds = new Set(playedGames.filter((game) => game.phaseCode === stage.code && game.roundNumber != null).map((game) => game.roundNumber)).size;
    if (total > 0) progress = { round: rounds, rounds: stage.gamesPerClub, played: stage.observed.gamesPlayed, total };
  }
  return { kind: "table", grouped, lines, progress };
}

// The clubs of the Play-In that reached the Playoffs; before the Playoffs start, the Play-In's scores.
export function playInResult(playInGames, playoffGames) {
  const played = playInGames.filter(hasScore);
  if (played.length === 0) return null;
  const playoffClubs = new Set(playoffGames.flatMap((game) => [game.localTeam?.clubCode, game.roadTeam?.clubCode]).filter(Boolean));
  if (playoffClubs.size > 0) {
    const through = new Map();
    for (const game of played) {
      for (const team of [game.localTeam, game.roadTeam]) {
        if (team?.clubCode && playoffClubs.has(team.clubCode) && !through.has(team.clubCode)) through.set(team.clubCode, team);
      }
    }
    if (through.size > 0) return { kind: "through", clubs: [...through.values()] };
  }
  return { kind: "games", games: played.map((game) => ({ game })) };
}

// One line per series, winner (or the club ahead) first. The elimination tournament lists its latest stage first.
export function seriesResult(stage, games, { elimination = false } = {}) {
  const series = new Map();
  for (const game of games.filter(hasScore)) {
    const local = game.localTeam;
    const road = game.roadTeam;
    if (!local?.clubCode || !road?.clubCode) continue;
    const key = pairKey(local.clubCode, road.clubCode);
    if (!series.has(key)) {
      series.set(key, {
        teams: { [local.clubCode]: local, [road.clubCode]: road },
        wins: { [local.clubCode]: 0, [road.clubCode]: 0 },
        games: 0,
        stageIndex: elimination ? eliminationStageOf(game.groupName) : -1,
        firstAt: String(game.scheduledAt ?? ""),
      });
    }
    const entry = series.get(key);
    entry.games += 1;
    if (game.localScore > game.roadScore) entry.wins[local.clubCode] += 1;
    else if (game.roadScore > game.localScore) entry.wins[road.clubCode] += 1;
  }
  if (series.size === 0) return null;

  const winTargetOf = (entry) => stage.winTarget ?? stage.knockoutRounds?.[entry.stageIndex]?.winTarget ?? null;
  const lines = [...series.values()]
    .sort((a, b) => b.stageIndex - a.stageIndex || a.firstAt.localeCompare(b.firstAt))
    .map((entry) => {
      const [a, b] = Object.keys(entry.teams);
      const [ahead, behind] = entry.wins[a] >= entry.wins[b] ? [a, b] : [b, a];
      return {
        ahead: entry.teams[ahead],
        behind: entry.teams[behind],
        aheadWins: entry.wins[ahead],
        behindWins: entry.wins[behind],
        stageName: elimination ? (ELIMINATION_STAGES[entry.stageIndex]?.single ?? null) : null,
        distance: winTargetOf(entry) != null && entry.games === 2 * winTargetOf(entry) - 1,
      };
    });
  const distance = lines.filter((line) => line.distance).length;
  const maxGames = stage.winTarget ? 2 * stage.winTarget - 1 : null;
  return {
    kind: "series",
    lines: lines.slice(0, MAX_SERIES_LINES),
    more: Math.max(0, lines.length - MAX_SERIES_LINES),
    distanceNote: distance > 0 ? `${distance} went ${maxGames ? `to game ${maxGames}` : "the distance"}` : null,
  };
}

// The final and the third-place game; while neither is played, the semifinals that are.
export function finalFourResult(games) {
  const played = games.filter(hasScore);
  const lines = [
    ["Final", played.find((game) => finalFourKind(game) === "final")],
    ["3rd place", played.find((game) => finalFourKind(game) === "third")],
  ].filter(([, game]) => game);
  if (lines.length > 0) return { kind: "games", games: lines.map(([label, game]) => ({ label, game })) };
  const semis = played.filter((game) => finalFourKind(game) === "semi");
  return semis.length > 0 ? { kind: "games", games: semis.map((game) => ({ label: "Semifinal", game })) } : null;
}
