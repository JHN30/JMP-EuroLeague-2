import { plotPosition } from "./court.js";
import { playerName } from "./events.js";
import { hasLocation, isFieldGoal, summarizeZones, } from "./zones.js";

const kind = (action) => (action.startsWith("3") ? "3PT" : "2PT");

// The located field goals of both teams as chart markers. Free throws, shots without a location and shots of any
// other team code are left out.
export function chartShots(shots, header) {
  const out = [];
  for (const s of shots) {
    if (!isFieldGoal(s) || !hasLocation(s)) continue;
    const side = s.team === header.homeCode ? "home" : s.team === header.awayCode ? "away" : null;
    if (!side) continue;
    const made = s.action.endsWith("M");
    const { x, y } = plotPosition(s.x, s.y);
    const label = `${playerName(s.player)} · ${shotPeriod(s.minute)} ${s.clock} · ${kind(s.action)} ${made ? "made" : "missed"}`;
    out.push({ id: s.id, side, made, x, y, label });
  }
  return out;
}

// A game minute's period: minutes 1 to 10 are Q1, ..., 31 to 40 Q4, then five minutes per overtime (41 to 45 is OT1).
export function shotPeriod(minute) {
  const m = Math.max(1, minute);
  return m <= 40 ? `Q${Math.ceil(m / 10)}` : `OT${Math.ceil((m - 40) / 5)}`;
}

const periodOrder = (label) => (label.startsWith("OT") ? 4 : 0) + Number(label.replace(/^\D+/, ""));

/** The periods with at least one shot, in game order. */
export const shotPeriods = (shots) =>
  [...new Set(shots.map((s) => shotPeriod(s.minute)))].sort((a, b) => periodOrder(a) - periodOrder(b));

/** A team's shots in the chosen period (null for all) and of the chosen player (null for all). */
export const selectShots = (shots, team, period, player) =>
  shots.filter((s) => s.team === team && (!period || shotPeriod(s.minute) === period) && (player == null || s.player === player));

const made = (s) => s.action.endsWith("M");
const count = (shots) => ({ made: shots.filter(made).length, attempted: shots.length });

/** Count team shots directly so attempts without a player still count once. */
export function fieldGoalCounts(shots) {
  return { ...count(shots), three: count(shots.filter((s) => s.action.startsWith("3"))) };
}

/**
 * Everyone on `team` who tried a field goal in the game, with their field goals in `period` (null for all), most
 * attempts first. A player without a shot in the period stays listed at 0/0.
 */
export function shooters(fieldGoals, team, period) {
  const mine = fieldGoals.filter((s) => s.team === team);
  const names = [...new Set(mine.map((s) => s.player).filter((name) => name?.trim()))];
  return names
    .map((player) => {
      const shots = selectShots(mine, team, period, player);
      return { player, ...fieldGoalCounts(shots) };
    })
    .sort((a, b) => b.attempted - a.attempted || b.made - a.made || a.player.localeCompare(b.player));
}

const AREAS = [
  ["At the rim", ["Restricted area"]],
  ["Paint", ["In the paint"]],
  ["Mid-range", ["Left corner mid-range", "Left wing mid-range", "Central mid-range", "Right wing mid-range", "Right corner mid-range"]],
  ["Corner 3", ["Left corner 3", "Right corner 3"]],
  ["Above-the-break 3", ["Left wing 3", "Top of the key 3", "Right wing 3", "Deep 3"]],
];

const pct = ({ made, attempted }) => (attempted ? (100 * made) / attempted : null);

/** Five comparison rows from the zones of each team's located field goals: percentage, made/attempted, better side. */
export function areaRows(home, away) {
  const [h, a] = [summarizeZones(home), summarizeZones(away)];
  const sum = (rows, zones) =>
    rows.filter((r) => zones.includes(r.zone)).reduce((n, r) => ({ made: n.made + r.made, attempted: n.attempted + r.attempts }), { made: 0, attempted: 0 });
  return AREAS.map(([label, zones]) => {
    const sides = [sum(h, zones), sum(a, zones)];
    const [hp, ap] = sides.map(pct);
    const text = (p) => (p === null ? "-" : `${p.toFixed(1)}%`);
    return {
      label,
      home: hp,
      away: ap,
      better: "high",
      display: [text(hp), text(ap)],
      detail: [`${sides[0].made}/${sides[0].attempted}`, `${sides[1].made}/${sides[1].attempted}`],
    };
  });
}

/**
 * A team's free throws in the chosen period (null for all) and of the chosen player (null for all), from play-by-play
 * (the shots feed lists only the made ones): FTM made, FTA missed.
 */
export function freeThrows(plays, team, period, player) {
  const mine = plays.filter(
    (p) => (p.type === "FTM" || p.type === "FTA") && p.team === team && (!period || p.period === period) && (!player || p.player === player),
  );
  return { made: mine.filter((p) => p.type === "FTM").length, attempted: mine.length };
}

/** "26-38 (68.4%)"; a shot type never tried reads "0-0 (-)". */
export const shootingLine = ({ made, attempted }) =>
  `${made}-${attempted} (${attempted ? `${((100 * made) / attempted).toFixed(1)}%` : "-"})`;

/** 2PT and 3PT made/attempted and eFG% (one decimal, or "-") of a set of field goals. */
export function shootingFigures(fieldGoals) {
  const two = count(fieldGoals.filter((s) => s.action.startsWith("2")));
  const three = count(fieldGoals.filter((s) => s.action.startsWith("3")));
  const fga = two.attempted + three.attempted;
  const efg = fga ? ((100 * (two.made + 1.5 * three.made)) / fga).toFixed(1) : "-";
  return { two, three, efg };
}

const ZONE_GROUPS = [
  ["Paint", ["Restricted area", "In the paint"]],
  ["Mid-range", ["Left corner mid-range", "Left wing mid-range", "Central mid-range", "Right wing mid-range", "Right corner mid-range"]],
  ["Threes", ["Left corner 3", "Left wing 3", "Top of the key 3", "Right wing 3", "Right corner 3", "Deep 3", "Backcourt"]],
];

/** One team's line in a comparison row: share of its located shots (one decimal, null with none) and made/attempted. */

/** A zone or a group total, both teams, and which one shot better (null when either took under 3, or they're level). */

const higher = (a, b, min) => {
  if (a.attempted < min || b.attempted < min) return null;
  const [x, y] = [pct(a), pct(b)];
  return x === y ? null : x > y ? 0 : 1;
};
const round1 = (v) => Math.round(10 * v) / 10;

/**
 * Each team's located field goals by zone, grouped Paint, Mid-range, and Threes (Backcourt with Threes), each group with
 * a total row. Zones neither team shot from are left out, and a group with none of them too.
 */
export function zoneComparison(home, away) {
  const sides = [summarizeZones(home), summarizeZones(away)];
  const totals = sides.map((rows) => rows.reduce((n, r) => n + r.attempts, 0));
  const cell = (side, zones) => {
    const rows = sides[side].filter((r) => zones.includes(r.zone));
    const made = rows.reduce((n, r) => n + r.made, 0);
    const attempted = rows.reduce((n, r) => n + r.attempts, 0);
    return { made, attempted, share: totals[side] ? round1((100 * attempted) / totals[side]) : null };
  };
  const line = (label, zones, total) => {
    const teams = [cell(0, zones), cell(1, zones)];
    return { label, total, teams, better: higher(teams[0], teams[1], 3) };
  };
  return ZONE_GROUPS.flatMap(([group, zones]) => {
    const rows = zones.map((z) => line(z, [z], false)).filter((l) => l.teams[0].attempted + l.teams[1].attempted > 0);
    return rows.length ? [{ group, rows: [...rows, line(`${group} total`, zones, true)] }] : [];
  });
}

/** Each period with shots: both teams' field goals and threes, and which shot the better FG% (null when level). */
export function quarterShooting(fieldGoals, codes) {
  return shotPeriods(fieldGoals).map((period) => {
    const teams = codes.map((code) => {
      const shots = selectShots(fieldGoals, code, period, null);
      return { fg: count(shots), three: count(shots.filter((s) => s.action.startsWith("3"))) };
    });
    return { period, teams, better: higher(teams[0].fg, teams[1].fg, 1) };
  });
}

const CONTEXTS = [
  ["Fast breaks", "fastBreak"],
  ["Second chances", "secondChance"],
  ["Off turnovers", "offTurnover"],
];

/**
 * Made field goals on fast breaks, second chances, and off turnovers: each team's baskets and their points (free throws
 * aren't counted), and which scored more (null when level).
 */
export function playContext(fieldGoals, codes) {
  return CONTEXTS.map(([label, flag]) => {
    const teams = codes.map((code) => {
      const made = fieldGoals.filter((s) => s.team === code && s.action.endsWith("M") && s[flag]);
      return { baskets: made.length, points: made.reduce((n, s) => n + (s.action.startsWith("3") ? 3 : 2), 0) };
    });
    const [a, b] = teams.map((t) => t.points);
    return { label, teams, better: a === b ? null : a > b ? (0) : (1) };
  });
}

/** A player's line in the shooting table: field goals, threes, eFG% (one decimal), and where they made the most. */

/**
 * Everyone on `team` who tried a field goal, in `shooters` order, with eFG% and the zone they made the most from (ties to
 * the better percentage, then the zones' order); null when they made none with a location.
 */
export function playerShooting(fieldGoals, team, period) {
  return shooters(fieldGoals, team, period).map((s) => {
    const shots = selectShots(fieldGoals, team, period, s.player);
    const zones = summarizeZones(shots.filter(hasLocation)).filter((z) => z.made > 0);
    const top = zones.reduce((best, z) => (!best || z.made > best.made || (z.made === best.made && z.made / z.attempts > best.made / best.attempts) ? z : best), null);
    return {
      ...s,
      efg: s.attempted ? round1((100 * (s.made + 0.5 * s.three.made)) / s.attempted) : null,
      best: top && { zone: top.zone, made: top.made, attempted: top.attempts },
    };
  });
}
