const minute = 60_000;

export function unavailable(game) {
  return game.status === "postponed" || game.status === "cancelled";
}

export function published(game) {
  return game.played === true || game.status === "completed";
}

export function inWindow(game, now) {
  const elapsed = now - Date.parse(game.scheduledAt);
  // The server can still be correcting a late final during the last ten minutes.
  return !published(game) && !unavailable(game) && elapsed >= -5 * minute && elapsed < 370 * minute;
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
  if (today.some(game => !unavailable(game))) return { today, next: [] };

  const future = timed.filter(game => Date.parse(game.scheduledAt) >= end && !unavailable(game) && !published(game));
  const first = future[0];
  if (!first) return { today, next: [] };
  const next = first.roundNumber == null || !first.phaseCode ? [first] : future.filter(game =>
    game.phaseCode === first.phaseCode && game.roundNumber === first.roundNumber);
  return { today, next };
}

export function groupFor(game, view, now) {
  if (unavailable(game)) return "Schedule changes";
  if (published(game) || view?.phase === "final") return "Finished";
  if (view?.scheduled || view?.phase === "pregame") return "Upcoming";
  if (view?.phase === "in-progress" && !view.done) return "Live";
  if (view?.phase === "finalizing" || Date.parse(game.scheduledAt) <= now) return "Awaiting update";
  return "Upcoming";
}
