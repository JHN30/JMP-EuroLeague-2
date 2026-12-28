import { isForfeit } from "../lib/forfeit";
import { formatDate } from "../lib/format";
import { published, resultLimit, unavailable } from "../live/gameDay";

// A game from the club's side. `score` is club first and only an official one; `outcome` is null without it, so a missing score is
// never a loss. A forfeit has an outcome but no margin, as its score was awarded.
function teamGame(game, clubCode) {
  const home = game.localTeam?.clubCode === clubCode;
  const [own, other] = home ? [game.localScore, game.roadScore] : [game.roadScore, game.localScore];
  const played = published(game);
  const scored = played && own != null && other != null;
  const forfeit = isForfeit(game);
  return {
    code: game.gameCode,
    game,
    home,
    opponent: home ? game.roadTeam : game.localTeam,
    played,
    forfeit,
    score: scored ? `${own}-${other}` : null,
    outcome: !scored ? null : own > other ? "win" : own < other ? "loss" : "tie",
    margin: scored && !forfeit ? own - other : null,
  };
}

// Oldest first, undated games last.
export function byDate(a, b) {
  const [first, second] = [a, b].map(({ game }) => Date.parse(game.scheduledAt) || Infinity);
  return first === second ? a.code - b.code : first - second;
}

// Every game in one place, oldest first. `schedule` is the page's sorting of the season (`classifyTeamGames`); `games` can already
// hold results newer than it. `upcoming` stays null while the season's status is unknown.
export function groupTeamGames(games, schedule, clubCode) {
  const neverPlayed = new Set(schedule.unplayed.map((game) => game.gameCode));
  const results = [];
  const upcoming = [];
  const archive = [];
  for (const entry of games.map((game) => teamGame(game, clubCode)).sort(byDate)) {
    if (entry.game.status === "cancelled" || (!entry.played && neverPlayed.has(entry.code))) archive.push(entry);
    else if (entry.played) results.push(entry);
    else upcoming.push(entry);
  }
  return { results, upcoming: schedule.upcoming ? upcoming : null, archive };
}

// Record, average margin and current streak of results given oldest first.
export function summarizeResults(results) {
  const outcomes = results.map((entry) => entry.outcome).filter((outcome) => outcome === "win" || outcome === "loss");
  const margins = results.map((entry) => entry.margin).filter((margin) => margin !== null);
  const wins = outcomes.filter((outcome) => outcome === "win").length;
  const last = outcomes.at(-1);
  return {
    record: outcomes.length ? `${wins}-${outcomes.length - wins}` : null,
    average: margins.length ? margins.reduce((sum, margin) => sum + margin, 0) / margins.length : null,
    streak: last ? { won: last === "win", count: outcomes.length - 1 - outcomes.findLastIndex((outcome) => outcome !== last) } : null,
  };
}

// The first game that can still be played: dated, not postponed, and not one from days ago whose result never came.
export function nextPlayable(upcoming, now) {
  return upcoming?.find(({ game }) => !unavailable(game) && now - Date.parse(game.scheduledAt) < resultLimit);
}

// The nearest other game against the same opponent: the one before this game, else the one after. `games` is oldest first.
export function nearestMeeting(entry, games) {
  const at = games.findIndex(({ code }) => code === entry.code);
  const same = (other) => other.opponent?.clubCode && other.opponent.clubCode === entry.opponent?.clubCode;
  const before = games.slice(0, at).findLast(same);
  if (before) return { entry: before, label: before.played ? "Previous meeting" : "Other meeting" };
  const after = games.slice(at + 1).find(same);
  return after ? { entry: after, label: after.played ? "Later meeting" : "Return fixture" } : null;
}

export function opponentName(opponent) {
  return opponent?.abbreviatedName ?? opponent?.name ?? "TBD";
}

// "Round 19", or the stage where the feed names no round.
export function roundName(game) {
  return game.roundName || (game.roundNumber != null ? `Round ${game.roundNumber}` : game.phaseName ?? "");
}

export const shortRound = (game) => roundName(game).replace(/\bRound (\d+)$/i, "R$1");

const OUTCOME_WORDS = { win: "won", loss: "lost", tie: "tied" };

// One spoken line for a control that shows only a crest and a number.
export function describeGame({ game, home, opponent, played, outcome, score, forfeit }) {
  return [
    roundName(game),
    `${home ? "home to" : "away to"} ${opponentName(opponent)}`,
    outcome ? `${OUTCOME_WORDS[outcome]} ${score}${forfeit ? " by forfeit" : ""}` : played ? "score unavailable" : null,
    game.scheduledAt ? formatDate(game.scheduledAt) : null,
  ].filter(Boolean).join(", ");
}
