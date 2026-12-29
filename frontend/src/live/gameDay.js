const minute = 60_000;
export const correctionLimit = 370 * minute;
// The schedule has a tip time but no final whistle. Allow a full day after the latest correction.
export const resultLimit = correctionLimit + 24 * 60 * minute;

export function unavailable(game) {
  return game.status === "postponed" || game.status === "cancelled";
}

export function published(game) {
  return game.played === true || game.status === "completed";
}

export function scoreWindow(game, now) {
  if (published(game) || unavailable(game)) return null;
  const elapsed = now - Date.parse(game.scheduledAt);
  if (!(elapsed >= -5 * minute && elapsed < resultLimit)) return null;
  return elapsed < correctionLimit ? "score" : "saved";
}

export function inWindow(game, now) {
  return scoreWindow(game, now) === "score";
}

export function gameDay(games, now) {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const end = new Date(now).setHours(24, 0, 0, 0);
  const timed = games.filter(game => Number.isFinite(Date.parse(game.scheduledAt)))
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || a.gameCode - b.gameCode);
  const today = timed.filter(game => {
    const tip = Date.parse(game.scheduledAt);
    return (tip >= start && tip < end) || inWindow(game, now);
  });
  const recent = timed.filter(game => {
    const tip = Date.parse(game.scheduledAt);
    return tip < start && now - tip < resultLimit && !unavailable(game) && !inWindow(game, now);
  });
  if (today.some(game => !unavailable(game))) return { today, recent, next: [] };

  const future = timed.filter(game => Date.parse(game.scheduledAt) >= end && !unavailable(game) && !published(game));
  const first = future[0];
  if (!first) return { today, recent, next: [] };
  const next = first.roundNumber == null || !first.phaseCode ? [first] : future.filter(game =>
    game.phaseCode === first.phaseCode && game.roundNumber === first.roundNumber);
  return { today, recent, next };
}

// Collection can stop mid-game. A delayed score still has a last known situation after polling ends.
export function stale(view) {
  return !!view?.delayed && !!view.score && !view.scheduled && !["final", "pregame"].includes(view.phase);
}

export function groupFor(game, view, now) {
  if (unavailable(game)) return "Schedule changes";
  if (published(game) || view?.phase === "final") return "Finished";
  if (view?.scheduled || (view?.phase === "pregame" && !view.delayed)) return "Upcoming";
  if (stale(view)) return "Awaiting update";
  if (view?.phase === "in-progress" && view.validAt && view.score && !view.done) return "Live";
  if (view?.phase === "finalizing" || Date.parse(game.scheduledAt) <= now) return "Awaiting update";
  return "Upcoming";
}

export function matchContext(game) {
  const round = game.roundName || (game.roundNumber != null ? `Round ${game.roundNumber}` : "");
  return [game.phaseName || game.phaseCode, round].filter(Boolean).join(" · ");
}

export function sharedContext(games) {
  if (!games.length) return "";
  const first = matchContext(games[0]);
  return games.every(game => matchContext(game) === first) ? first : "";
}
