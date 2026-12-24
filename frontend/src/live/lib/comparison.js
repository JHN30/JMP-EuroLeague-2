import { shots, TEAM_FOULS_HINT, totals, } from "./boxstats.js";
import { playerName } from "./events.js";
import { gameFlow, } from "./flow.js";
import { gameTime } from "./format.js";
import { periodColumns, periodPlayed, periodScore } from "./quarters.js";
import { lastScoringPlay } from "./scoring.js";
import { hasLocation, shotZone } from "./zones.js";

/** One team's points by shot type, for the stacked bar. */

/** One stat for the starters and the bench, each as [home, away]; `better` says whether more or fewer wins. */

/** A panel and the column it belongs to. */

/** The team with more extra chances (offensive rebounds + opponent turnovers - own turnovers) and by how many. */

/** Phone labels for the longer stat names, so each row keeps one line beside its two value columns. */
const SHORT = {
  "Offensive rebounds": "Off. rebounds",
  "Defensive rebounds": "Def. rebounds",
  "Points in the paint": "Paint points",
  "Fast-break points": "Fast breaks",
  "Second-chance points": "2nd chances",
  "Points off turnovers": "Off turnovers",
  "Points per 100 possessions": "Pts per 100",
  "Offensive rebound %": "Off. rebound %",
  "Defensive rebound %": "Def. rebound %",
  "Three-point attempt rate": "3PA rate",
  "Assists per turnover": "Assists per TO",
  "Field goals %": "FG %",
  "Two-pointers %": "2PT %",
  "Three-pointers %": "3PT %",
  "Free throws %": "FT %",
  "Points per shot": "Pts per shot",
  "Free-throw rate": "FT rate",
  "Assisted baskets": "Assisted FG",
  "Longest drought": "Drought",
};

const PAINT = new Set(["Restricted area", "In the paint"]);
const div = (part, whole, scale = 100) => (whole > 0 ? Math.round((10 * scale * part) / whole) / 10 : null);
const score = ([home, away]) => `${home}–${away}`;

/** Box score team totals in the shape every formula here uses. */
function team(p) {
  const t = totals(p),
    ft = shots(p.ft),
    two = shots(p.two);
  return {
    ...t,
    twoMade: two.made,
    ftm: ft.made,
    fta: ft.attempted,
    possessions: t.fga + 0.44 * ft.attempted - p.offRebounds + p.turnovers,
  };
}

/** Where a run began: the same score with the running team's points taken back. */
function runSpan(run) {
  if (!run) return "";
  const start = [...run.score];
  start[run.team] -= run.size;
  return `${score(start)} → ${score(run.score)}`;
}

/** Where a drought began, short enough to sit beside its length on a laptop: "from Q4 3:04". */
const droughtStart = (d) => (d ? `from ${d.from.period} ${d.from.clock.replace(/^0/, "")}` : "");

/** Each team's top two players for a stat, "C. Jones 7 · A. Lakic 6", leaving out zeros; ties keep box order. */
function leadersOf(sides, value) {
  return sides.map((t) =>
    t.players
      .map((p) => ({ name: playerName(p.name), v: value(p) }))
      .filter((p) => p.v > 0)
      .sort((a, b) => b.v - a.v)
      .slice(0, 2)
      .map((p) => `${p.name} ${p.v}`)
      .join(" · "),
  );
}

/**
 * Each team's highest-scoring period: its points and the period's label; null before any period has points, or while
 * the periods leave some of the team's points out, since those could make another one the best.
 */
function bestPeriods(box) {
  const columns = periodColumns(box);
  return box.slice(0, 2).map((t) => {
    let best = null,
      sum = 0;
    for (const { key, label } of columns) {
      const points = t.quarters[key] ?? 0;
      sum += points;
      if (points > (best?.points ?? 0)) best = { points, label };
    }
    return sum < t.totals.points ? null : best;
  });
}

/**
 * Points each team scored in the last 5:00 of Q4 and of each overtime while the score before the play was within 5.
 * Plays without a score are skipped; each scoring play adds what it changed.
 */
export function clutchPoints(plays) {
  const scored = [0, 0];
  let prev = [0, 0];
  for (const p of plays) {
    if (!p.score) continue;
    const [m, s] = p.clock.split(":").map(Number);
    const late = (p.period === "Q4" || p.period.startsWith("OT")) && m * 60 + s <= 300;
    if (late && Math.abs(prev[0] - prev[1]) <= 5)
      for (const side of [0, 1]) scored[side] += Math.max(0, p.score[side] - prev[side]);
    prev = p.score;
  }
  return scored;
}

/** Only compare known pairs. A played, tied period counts for neither team. */
export function quartersWon(box, current = 0) {
  const played = periodColumns(box)
    .filter(({ key, n }) => periodPlayed(box, key, n, current))
    .map(({ key }) => periodScore(box, key)).filter(Boolean);
  const won = played.length
    ? [0, 1].map(side => played.filter(pair => pair[side] > pair[1 - side]).length)
    : [null, null];
  return { won, played: played.length };
}

/**
 * The Team comparison tab's groups, from box score totals and starter flags, Header's team fouls, made twos located in
 * the paint, the shooting graphic feed's rows, and the game flow. Starters vs bench leaves the team turnovers out of
 * both units (the Comparison feed adds them to the bench). Possessions = FGA + 0.44·FTA − OREB + TOV. `periods` is the
 * box score with its period points settled (`reconcileBox`), and `current` the period being played. `partial` plays give
 * no game flow.
 */
export function comparisonGroups({ box, periods: periodBox, current, header, plays, partial, points, feed, final }) {
  if (!box || box.length < 2 || !header) return null;
  const sides = box.slice(0, 2);
  const [home, away] = sides.map((t) => t.totals);
  const [h, a] = [home, away].map(team);
  const both = (f) => [f(home, h, 0), f(away, a, 1)];
  const row = (label, [hv, av], extra = {}) => ({
    label,
    ...(SHORT[label] ? { short: SHORT[label] } : {}),
    home: hv,
    away: av,
    ...extra,
  });
  const pct = (label, f) => {
    const [x, y] = both((p, t) => f(t, p));
    return row(label, [div(x.made, x.attempted), div(y.made, y.attempted)], {
      decimals: 1,
      better: "high",
      detail: [`${x.made}/${x.attempted}`, `${y.made}/${y.attempted}`],
    });
  };

  const codes = [header.homeCode, header.awayCode];
  const paint = codes.map(
    (code) => !points ? null : 2 * points.filter((s) => s.team === code && s.action === "2FGM" && PAINT.has(shotZone(s) ?? "")).length,
  );
  const unplaced = points?.filter((s) => s.action === "2FGM" && !hasLocation(s)).length;
  const fromFeed = (label) => {
    const r = feed?.find((x) => x.label === label);
    return r ? [r.home, r.away] : [null, null];
  };
  const unit = (starter, value) =>
    sides.map((t) => t.players.filter((p) => p.starter === starter).reduce((s, p) => s + value(p), 0));

  const flow = partial || !lastScoringPlay(plays) ? null : gameFlow(plays, final);
  const droughts = flow && [flow.droughts[0]?.seconds ?? 0, flow.droughts[1]?.seconds ?? 0];
  const periods = bestPeriods(periodBox);
  const fouls = header.fouls;
  const split = both((p, t) => ({ two: 2 * t.twoMade, three: 3 * t.threes, ft: t.ftm, total: p.points }));
  const lead = (value) => ({ leaders: leadersOf(sides, value) });
  const units = (
    [
      ["Points", (p) => p.points, "high"],
      ["Rebounds", (p) => p.rebounds, "high"],
      ["Assists", (p) => p.assists, "high"],
      ["Steals", (p) => p.steals, "high"],
      ["Turnovers", (p) => p.turnovers, "low"],
    ]
  ).map(([label, value, better]) => ({ label, starters: unit(true, value), bench: unit(false, value), better }));
  const foulsDiffer = (fouls[0] !== null || fouls[1] !== null) && (fouls[0] !== home.foulsCommitted || fouls[1] !== away.foulsCommitted);

  // Turnovers the box score credits to the team rather than a player.
  const teamTurnovers = sides.map((t) => t.totals.turnovers - t.players.reduce((s, p) => s + p.turnovers, 0));
  const ratings = both((p, t) => div(p.points, t.possessions));
  const net = ratings[0] === null || ratings[1] === null ? null : Math.round(10 * (ratings[0] - ratings[1])) / 10;
  const signed = (v) => (v === null ? "-" : v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
  const extra = both((p, _, side) => p.offRebounds + (side ? home : away).turnovers - p.turnovers);
  const clutch = clutchPoints(plays);
  const quarters = quartersWon(periodBox, current);
  const opp = (side) => (side ? home : away);
  const oppTeam = (side) => (side ? h : a);

  return {
    split,
    units,
    chances: { team: extra[0] === extra[1] ? null : extra[0] > extra[1] ? 0 : 1, size: Math.abs(extra[0] - extra[1]) },
    groups: [
      {
        column: "traditional",
        title: "Shooting",
        rows: [
          pct("Field goals %", (t) => ({ made: t.fgm, attempted: t.fga })),
          pct("Two-pointers %", (_, p) => shots(p.two)),
          pct("Three-pointers %", (_, p) => shots(p.three)),
          pct("Free throws %", (_, p) => shots(p.ft)),
        ],
      },
      {
        column: "traditional",
        title: "Rebounds",
        rows: [
          row("Offensive rebounds", both((p) => p.offRebounds), { better: "high", ...lead((p) => p.offRebounds) }),
          row("Defensive rebounds", both((p) => p.defRebounds), { better: "high", ...lead((p) => p.defRebounds) }),
          row("Total rebounds", both((p) => p.rebounds), { better: "high", ...lead((p) => p.rebounds) }),
        ],
      },
      {
        column: "traditional",
        title: "Ball and defense",
        rows: [
          row("Assists", both((p) => p.assists), { better: "high", ...lead((p) => p.assists) }),
          row("Turnovers", both((p) => p.turnovers), {
            better: "low",
            ...lead((p) => p.turnovers),
            detail: teamTurnovers.some((n) => n > 0)
              ? (teamTurnovers.map((n) => (n > 0 ? `${n} team` : "")))
              : undefined,
          }),
          row("Steals", both((p) => p.steals), { better: "high", ...lead((p) => p.steals) }),
          row("Blocks", both((p) => p.blocks), { better: "high", ...lead((p) => p.blocks) }),
          row("Blocks against", both((p) => p.blocksAgainst), { better: "low", ...lead((p) => p.blocksAgainst) }),
          row("Fouls committed", both((p) => p.foulsCommitted), { better: "low", ...lead((p) => p.foulsCommitted) }),
          row("Fouls drawn", both((p) => p.foulsDrawn), { better: "high", ...lead((p) => p.foulsDrawn) }),
          // Header's team fouls only when they differ from the box score's (technical and unsportsmanlike fouls).
          ...(foulsDiffer ? [row("Team fouls", fouls, { better: "low", hint: TEAM_FOULS_HINT })] : []),
        ],
      },
      {
        column: "traditional",
        title: "Where the points came from",
        rows: [
          row("Points in the paint", paint, {
            better: "high",
            note: unplaced ? `${unplaced} made ${unplaced === 1 ? "two" : "twos"} without a location left out` : undefined,
          }),
          row("Fast-break points", fromFeed("Fast-break points"), { better: "high" }),
          row("Second-chance points", fromFeed("Second-chance points"), { better: "high" }),
          row("Points off turnovers", fromFeed("Points off turnovers"), { better: "high" }),
          row("Bench points", sides.every(t => t.players.filter(p => p.starter).length === 5) ? units[0].bench : [null, null], { better: "high" }),
        ],
      },
      { column: "traditional", title: "Starters vs bench", rows: [] },
      {
        column: "advanced",
        title: "Efficiency",
        rows: [
          row("Possessions", both((_, t) => Math.round(t.possessions * 10) / 10), { decimals: 1 }),
          row("Points per 100 possessions", ratings, { decimals: 1, better: "high" }),
          row("Net rating", [net, net === null ? null : -net || 0], {
            better: "high",
            display: [signed(net), signed(net === null ? null : -net || 0)],
            note: "Points per 100 possessions minus the opponent's",
          }),
          row("True shooting %", both((p, t) => div(p.points, 2 * (t.fga + 0.44 * t.fta))), { decimals: 1, better: "high" }),
          row("Points per shot", both((p, t) => (t.fga ? Math.round((100 * (p.points - t.ftm)) / t.fga) / 100 : null)), {
            decimals: 2,
            better: "high",
            note: "Field-goal points per field-goal attempt; free throws left out",
          }),
          row("PIR", both((p) => p.pir), { better: "high", ...lead((p) => p.pir) }),
        ],
      },
      {
        column: "advanced",
        title: "Four factors",
        rows: [
          row("Effective FG %", both((_, t) => div(t.fgm + 0.5 * t.threes, t.fga)), { decimals: 1, better: "high" }),
          row("Turnover %", both((p, t) => div(p.turnovers, t.possessions)), { decimals: 1, better: "low" }),
          row("Offensive rebound %", both((p, _, side) => div(p.offRebounds, p.offRebounds + opp(side).defRebounds)), {
            decimals: 1,
            better: "high",
          }),
          row("Free-throw rate", both((_, t) => div(t.fta, t.fga)), {
            decimals: 1,
            better: "high",
            note: "Free throws per 100 shots",
          }),
        ],
      },
      {
        column: "advanced",
        title: "Rates and style",
        rows: [
          row("Three-point attempt rate", both((p, t) => div(shots(p.three).attempted, t.fga)), {
            decimals: 1,
            note: "Share of field-goal attempts taken from three",
          }),
          row("Assisted baskets", both((p, t) => div(p.assists, t.fgm)), {
            decimals: 1,
            better: "high",
            detail: both((p, t) => `${p.assists}/${t.fgm}`),
            note: "Share of made field goals that came from an assist",
          }),
          row("Assists per turnover", both((p) => div(p.assists, p.turnovers, 1)), { decimals: 1, better: "high" }),
          row("Steal %", both((p, _, side) => div(p.steals, oppTeam(side).possessions)), {
            decimals: 1,
            better: "high",
            note: "Steals per 100 opponent possessions",
          }),
          row("Block %", both((p, _, side) => div(p.blocks, shots(opp(side).two).attempted)), {
            decimals: 1,
            better: "high",
            note: "Blocks per 100 opponent two-point attempts",
          }),
          row("Defensive rebound %", both((p, _, side) => div(p.defRebounds, p.defRebounds + opp(side).offRebounds)), {
            decimals: 1,
            better: "high",
          }),
        ],
      },
      {
        column: "advanced",
        title: "Game flow",
        rows: !flow ? [] : [
          row("Largest lead", [flow.leads[0]?.size ?? 0, flow.leads[1]?.size ?? 0], {
            better: "high",
            detail: [0, 1].map((i) => {
              const l = flow.leads[i];
              return l ? `${l.period} ${l.clock}` : "";
            }),
          }),
          row("Biggest run", [flow.runs[0]?.size ?? 0, flow.runs[1]?.size ?? 0], {
            better: "high",
            detail: [runSpan(flow.runs[0]), runSpan(flow.runs[1])],
          }),
          row("Runs of 6+", flow.bigRuns, { better: "high", note: "Unanswered runs that reached 6 points" }),
          row("Time leading", [flow.leading.home, flow.leading.away], {
            better: "high",
            display: [gameTime(flow.leading.home), gameTime(flow.leading.away)],
          }),
          row("Lead changes", [flow.changes, null], { shared: true }),
          row("Ties", [flow.ties, null], { shared: true }),
          row("Longest drought", droughts, {
            better: "low",
            display: [gameTime(droughts[0]), gameTime(droughts[1])],
            detail: [droughtStart(flow.droughts[0]), droughtStart(flow.droughts[1])],
            note: "The longest stretch of game time without a point, and when it began",
          }),
          row("Best period", [periods[0]?.points ?? null, periods[1]?.points ?? null], {
            better: "high",
            detail: [periods[0]?.label ?? "", periods[1]?.label ?? ""],
          }),
          row("Quarters won", quarters.won, {
            better: "high",
            display: quarters.played ? [`${quarters.won[0]} of ${quarters.played}`, `${quarters.won[1]} of ${quarters.played}`] : undefined,
          }),
          row("Clutch points", clutch, {
            better: "high",
            note: "Points in the last 5 minutes of the fourth quarter and overtime with the score within 5",
          }),
          row("Timeouts taken", header.timeouts),
        ],
      },
    ],
  };
}
