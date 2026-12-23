import { gameKey } from "./scores.js";
import { published, unavailable } from "./gameDay.js";

export function confirmedInRound(confirmed, season, games) {
  const keys = new Set();
  for (const game of games) {
    const key = gameKey(season, game.gameCode);
    if (confirmed.has(key) && !published(game) && !unavailable(game)) keys.add(key);
  }
  return keys.size;
}

// Schedule time alone cannot confirm a game. Keep provisional scores separate from warehouse results.
export function fixtureStatus(view) {
  if (!view || view.scheduled) return null;
  if (view.delayed) return "Updates delayed";
  if (view.phase === "final") return view.period?.startsWith("OT") ? `Final · ${view.period}` : "Final";
  if (view.done) return "Awaiting result";
  if (view.phase === "finalizing") return "Finalizing";
  if (view.phase === "pregame") return "Pregame";
  if (view.phase !== "in-progress" || !view.validAt || !view.score) return "Awaiting update";
  return ["Live", view.period, view.clock].filter(Boolean).join(" · ");
}
