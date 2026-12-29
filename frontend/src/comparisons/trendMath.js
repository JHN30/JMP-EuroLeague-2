export const TEAM_METRICS = { margin: "Margin", scored: "Scored", allowed: "Allowed" };
export const PLAYER_METRICS = {
  pir: "PIR", pts: "Points", reb: "Rebounds", ast: "Assists", min: "Minutes",
  ts: "True shooting", usage: "Usage", per: "PER", gameScore: "Game Score",
};

export function average(values) {
  const known = values.filter(Number.isFinite);
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
}

export function formatTrend(value, metric, { exact = false, delta = false } = {}) {
  if (value == null) return "—";
  const sign = (metric === "margin" || delta) && value >= 0.05 ? "+" : "";
  const rate = metric === "ts" || metric === "usage";
  const suffix = rate ? (delta ? " pp" : "%") : "";
  const digits = exact && Number.isInteger(value) ? 0 : 1;
  return sign + (Math.abs(value) < 0.05 ? 0 : value).toFixed(digits).replace("-", "−") + suffix;
}

export function record(games) {
  const wins = games.filter((game) => game.won).length;
  return games.length ? `${wins}–${games.length - wins}` : "—";
}

// Align by recency, not round. Missing appearances are gaps on the older end.
// Look before the displayed window so the first visible average can include two earlier games.
export function seriesFor(pair, metric, count, rolling = false) {
  return pair.map(({ games }) => Array.from({ length: count }, (_, index) => {
    const end = games.length - count + index + 1;
    if (!rolling) return games[end - 1]?.[metric] ?? null;
    if (end < 3) return null;
    const values = games.slice(end - 3, end).map((game) => game[metric]);
    return values.every(Number.isFinite) ? average(values) : null;
  }));
}

// Both axes use the same domain. Never draw a line across missing samples.
export function plotScale(series, baselines = []) {
  const values = [...series.flat(), ...baselines].filter(Number.isFinite);
  const minimum = values.length ? Math.min(...values) : 0;
  const maximum = values.length ? Math.max(...values) : 0;
  // The compact previews show the observed range. The expanded chart includes zero.
  const padding = Math.max((maximum - minimum) * 0.1, 0.5);
  const low = baselines.length ? minimum - padding : Math.min(0, minimum);
  const high = baselines.length ? maximum + padding : Math.max(0, maximum);
  const step = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 100].find((n) => n * 5 >= high - low) ?? 100;
  const bottom = baselines.length ? low : Math.floor(low / step) * step;
  const top = baselines.length ? high : Math.max(bottom + step, Math.ceil(high / step) * step);
  const x = (index) => series[0].length === 1 ? 50 : (index * 100) / (series[0].length - 1);
  const y = (value) => (100 * (top - value)) / (top - bottom);
  const line = (points) => points.map((value, i) =>
    value == null ? "" : `${points[i - 1] == null ? "M" : "L"}${x(i)} ${y(value)}`
  ).join(" ");
  return { x, y, line, ticks: baselines.length ? [] : Array.from({ length: (top - bottom) / step + 1 }, (_, i) => bottom + i * step) };
}
