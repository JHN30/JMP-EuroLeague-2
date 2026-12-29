import { gameKey } from "./scores.js";
import { published, stale, unavailable } from "./gameDay.js";
import { breakLabel } from "./lib/moments.js";

export function confirmedInRound(confirmed, season, games) {
  const keys = new Set();
  for (const game of games) {
    const key = gameKey(season, game.gameCode);
    if (confirmed.has(key) && !published(game) && !unavailable(game)) keys.add(key);
  }
  return keys.size;
}

export function gameSituation(view) {
  return breakLabel(view) ?? [view.period, view.clock].filter(Boolean).join(" · ");
}

// Schedule time alone cannot confirm a game. Keep provisional scores separate from warehouse results.
export function fixtureStatus(view) {
  if (!view || view.scheduled) return null;
  if (stale(view)) {
    const last = gameSituation(view);
    return last ? `Last · ${last}` : "Last score";
  }
  if (view.phase === "final") return view.period?.startsWith("OT") ? `Final · ${view.period}` : "Final";
  if (view.done) return "Awaiting result";
  if (view.phase === "finalizing") return "Finalizing";
  if (view.phase === "pregame" && !view.delayed) return "Pregame";
  if (!view.score || view.phase === "pregame") return null;
  if (view.phase !== "in-progress" || !view.validAt) return "Last score";
  return ["Live", gameSituation(view)].filter(Boolean).join(" · ");
}
