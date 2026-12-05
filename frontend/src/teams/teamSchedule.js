// The club's unplayed games, sorted once for the whole team page from its season history (the API's own `status=scheduled`
// rule: not played, not cancelled, and not in a cancelled season), so every view reads the same answer.
// `games` is the history in date order, undefined until it loads; `seasonCancelled` is null until the season's status is known.
// - `unplayed`: never going to be played, as the league cancelled the game or the whole season. Known from the history alone
//   for a cancelled game, so it is filled even while the season's status is unknown.
// - `upcoming`: still to be played, in date order; null while the history or the season's status is unknown, so callers can
//   tell "none left" from "not known".
export function classifyTeamGames(games, seasonCancelled) {
  const upcoming = [];
  const unplayed = [];
  for (const game of games ?? []) {
    if (game.played) continue;
    if (game.status === "cancelled" || seasonCancelled === true) unplayed.push(game);
    else upcoming.push(game);
  }
  return { upcoming: games && seasonCancelled !== null ? upcoming : null, unplayed };
}
