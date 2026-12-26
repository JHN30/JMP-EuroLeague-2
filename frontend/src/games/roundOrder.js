import { breakPeriod, periodNumber } from "../live/lib/quarters";
import { published, stale, unavailable } from "../live/gameDay";
import { localDayKey } from "../lib/format";

export function gameState(game, view, cancelled, now) {
  if (published(game)) return "final";
  if (cancelled || unavailable(game)) return "changed";
  if (view?.scheduled || (view?.phase === "pregame" && !view.delayed)) return "next";
  if (view?.phase === "final") return "final";
  if (stale(view)) return "last";
  if (view?.phase === "in-progress" && view.validAt && view.score && !view.done) return "live";
  if (view?.phase === "finalizing" || (view?.done && view.score)) return "pending";
  return Date.parse(game.scheduledAt) <= now ? "pending" : "next";
}

function period(view) {
  return periodNumber(view.period || breakPeriod(view));
}

function priority(row) {
  const quarter = period(row.view);
  if (quarter > 4) return 0;
  if (quarter === 4) return row.margin <= 5 ? 1 : 2;
  return 6 - quarter;
}

// Score corrections update the numbers immediately. Only a period or membership
// change takes a fresh snapshot of margins for ordering the live group.
export function rankLive(rows, previous) {
  const live = rows.filter(row => row.state === "live");
  const key = live.map(row => row.game.gameCode + ":" + period(row.view)).join(",");
  if (previous?.key === key) return previous;
  const ranked = live.map(row => ({ ...row, margin: Math.abs(row.view.score[0] - row.view.score[1]) }));
  ranked.sort((a, b) => priority(a) - priority(b) || a.margin - b.margin ||
    Date.parse(a.game.scheduledAt) - Date.parse(b.game.scheduledAt) || a.game.gameCode - b.game.gameCode);
  return { key, order: ranked.map(row => row.game.gameCode) };
}

export function sectionsFor(rows, order) {
  const days = new Map();
  const playing = [];
  for (const row of rows) {
    if (row.state === "live") {
      playing.push(row);
      continue;
    }
    const key = localDayKey(row.tip) ?? "tbc";
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(row);
  }
  const sections = [];
  if (playing.length) {
    playing.sort((a, b) => order.indexOf(a.game.gameCode) - order.indexOf(b.game.gameCode));
    sections.push({ key: "live", rows: playing });
  }
  for (const [key, games] of days) {
    if (key !== "tbc") sections.push({ key, rows: games });
  }
  if (days.has("tbc")) sections.push({ key: "tbc", rows: days.get("tbc") });
  return sections;
}
