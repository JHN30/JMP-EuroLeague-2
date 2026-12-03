// The team page reads the club's season history and its scheduled-only fixtures through two cache entries, which can
// answer from different moments. These two rules give every game one classification across the page.

// The fixtures still to be played, in the schedule's own order: a game the history has already seen played or cancelled is
// dropped, and a cancelled season owes none. A fixture the history has not loaded yet stays. Null while the schedule is
// unknown (loading or failed), so callers can tell "none left" from "not known".
export function reconcileSchedule(scheduledGames, historyGames, seasonCancelled) {
  if (!scheduledGames) return null;
  if (seasonCancelled) return [];
  const settled = new Set((historyGames ?? []).filter((game) => game.played || game.status === "cancelled").map((game) => game.gameCode));
  return scheduledGames.filter((game) => !settled.has(game.gameCode));
}

// A history row that was never going to be played: the league cancelled it, or the whole season was cancelled. A row only
// missing from the schedule is not enough; it may simply be newer than the history.
export function isArchivedUnplayed(game, seasonCancelled) {
  return !game.played && (game.status === "cancelled" || seasonCancelled);
}
