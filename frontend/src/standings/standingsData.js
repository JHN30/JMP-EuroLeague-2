import {
  derivedFigures,
  halfTimeRecords,
  marginStats,
  quarterProfile,
  shapeLabel,
  splitFiguresByClub,
  resultsByClub,
} from "./breakdownUtils";

export const views = { overall: "Overall", home: "Home", away: "Away", last10: "Last 10" };
export const breakdowns = { form: "Streaks and form", margins: "Winning margins", flow: "Ahead/behind" };
export const scopes = { RS: "Regular season", TS: "Top 16", all: "All games", PS: "Postseason" };
export const sections = {
  overview: "Overview",
  ratings: "Ratings",
  factors: "Four factors",
  schedule: "Schedule",
  splits: "Splits",
  explained: "Explained",
};
export const rec = (w, l) => (w == null || l == null ? "—" : w + "–" + l);
export const record = (obj) => rec(obj?.w, obj?.l);
export const sign = (n, d = 0) => (n == null ? "—" : (Number(n.toFixed(d)) > 0 ? "+" : "") + n.toFixed(d));
export const decimal = (n) => (n == null ? "—" : Number(n).toFixed(1));
export const pct = (n) => (n == null ? "—" : decimal(n * 100) + "%");
export const byClub = (items) => new Map(items?.map((t) => [t.clubCode, t]));
export const options = (rows) => Object.fromEntries(rows.map((r) => [r.clubCode, r.short]));
export function enrich(entry, teams) {
  const team = teams.get(entry.clubCode);
  return {
    ...entry,
    short: team?.abbreviatedName || entry.clubName || entry.clubCode,
    tv: team?.tvCode || entry.clubTvCode || entry.clubCode,
    crestUrl: entry.crestUrl || team?.crestUrl,
  };
}

const NO_TOTALS = { gamesPlayed: null, gamesWon: null, gamesLost: null, pointsFor: null, pointsAgainst: null, pointsDifference: null };

export function tableRows({ entries, view, year, results, race, flow, net, round, teams }) {
  const clubs = resultsByClub(results);
  const eligible = new Set(entries.map((t) => t.clubCode));
  const splits = splitFiguresByClub(entries, view, results, { round, seasonCode: year });
  const netField = { home: "homeNetRating", away: "awayNetRating", last10: "last10NetRating" }[view] || "netRating";
  const prev = byClub(race.at(-2)?.standings);
  return entries
    .filter((entry) => entry.basic != null)
    .map((entry) => {
      const id = entry.clubCode,
        basic = entry.basic;
      const all = (clubs.get(id) || []).filter((g) => eligible.has(g.opponentCode) && (g.roundNumber == null || g.roundNumber <= round));
      const games =
        view === "last10"
          ? all.slice(-10)
          : view === "home"
            ? all.filter((g) => g.home)
            : view === "away"
              ? all.filter((g) => !g.home)
              : all;
      const f = splits?.get(id) ?? (view in views && view !== "overall" ? NO_TOTALS : basic);
      const q = quarterProfile(games),
        past = prev.get(id);
      const track = race.map((r) => r.standings.find((t) => t.clubCode === id)?.position ?? null);
      let streak = 0;
      for (const game of games) streak = game.pointsFor > game.pointsAgainst ? Math.max(streak, 0) + 1 : Math.min(streak, 0) - 1;
      // Without the results there is nothing to count: a figure from an empty list would read as a real zero.
      const missing = !results;
      return {
        ...enrich(entry, teams),
        ...f,
        missing,
        id,
        all,
        games,
        track,
        streak: missing ? null : streak,
        fig: missing ? null : derivedFigures(games),
        m: marginStats(games),
        quarters: q,
        shape: q && shapeLabel(q),
        half: missing ? null : halfTimeRecords(games),
        flow: flow.get(id),
        net: net.get(id)?.[netField],
        expected: net.get(id)?.pythagoreanWins,
        rank: basic.position,
        delta: past?.position != null ? past.position - basic.position : null,
        rate: f.gamesPlayed ? f.gamesWon / f.gamesPlayed : null,
        record: rec(f.gamesWon, f.gamesLost),
      };
    });
}

export function groupRows(rows, group, split) {
  const visible = group ? rows.filter((r) => r.groupName === group) : rows;
  if (!split) return visible;
  // A split has no order of its own until its results load.
  if (visible.some((r) => r.missing)) {
    return [...visible].sort((a, b) => a.basic.position - b.basic.position).map((r) => ({ ...r, rank: null }));
  }
  return [...visible]
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.pointsDifference - a.pointsDifference)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export function zone(pos, lines) {
  return lines.find((t) => pos >= t.from && pos <= t.to)?.tier ?? "out";
}
