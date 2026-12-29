import { gameCounts, ordinal, playerName } from "./events.js";
import { elapsedSeconds } from "./flow.js";
import { periodNumber } from "./quarters.js";
import { currentRunTag, historyGaps } from "./scoring.js";

/** A sentence piece: plain text, or a player's name (shown bold). */

/** Game events, scoring plays, other key moments, then everything else, quieter. */

/** Two plays recorded for one action sit next to each other, in the same period, at most this far apart on the clock. */
export const PAIR_SECONDS = 4;

const madeFieldGoal = new Set(["2FGM", "3FGM"]);
const missedFieldGoal = new Set(["2FGA", "3FGA"]);
const fouls = new Set(["CM", "OF", "CMU_DI", "CMU_FL", "CMT1", "CMT2"]);
const personalFouls = new Set(["CM", "OF"]);
const isSub = (p) => p.type === "IN" || p.type === "OUT";
const seconds = (clock) => {
  const m = /^(\d+):(\d{2})$/.exec(clock);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

/** "04:42" → "4:42"; anything else as recorded. */
export const shortClock = (clock) => clock.replace(/^0(\d):/, "$1:");

/** Whether `b` is recorded for the same action as `a`: adjacent, same period, within `PAIR_SECONDS`, and the team relation. */
function pairs(a, b, sameTeam) {
  if (!a || !b || a.period !== b.period) return false;
  if ((a.team === b.team) !== sameTeam) return false;
  return Math.abs(seconds(a.clock) - seconds(b.clock)) <= PAIR_SECONDS;
}

const name = (p) => ({ name: playerName(p.player) });
const count = (p) => Number(p.description.match(/\((\d+)\)\s*$/)?.[1]) || 0;
const nth = (p, noun) => (count(p) ? `${ordinal(count(p))} ${noun}` : "");
const join = (...parts) => parts.filter(Boolean).join(" · ");
/** "15 pts · 3/6 3PT" from the shot counter "(3/6 - 15 pt)". */
function shotDetail(p) {
  const m = p.description.match(/\((\d+)\/(\d+)\s*-\s*(\d+)\s*pt\)\s*$/);
  const kind = p.type.startsWith("3") ? "3PT" : p.type.startsWith("2") ? "2PT" : "FT";
  return m ? `${m[3]} pts · ${m[1]}/${m[2]} ${kind}` : "";
}
const shotWords = {
  "2FGM": "hits a two",
  "3FGM": "hits a three",
  "2FGA": "misses a two",
  "3FGA": "misses a three",
  FTM: "makes a free throw",
  FTA: "misses a free throw",
};
const foulWords = {
  CM: ["fouls", "commits a foul"],
  OF: ["commits an offensive foul on", "commits an offensive foul"],
  CMU_DI: ["commits a disruptive foul on", "commits a disruptive foul"],
  CMU_FL: ["commits a flagrant foul on", "commits a flagrant foul"],
  CMT1: ["gets a technical foul", "gets a technical foul"],
  CMT2: ["gets a second technical foul", "gets a second technical foul"],
};
function foulDetail(p) {
  const n = count(p);
  if (!n) return "";
  return join(`${ordinal(n)} foul`, personalFouls.has(p.type) && n === 5 ? "fouled out" : "");
}
const titles = {
  TOUT: "Timeout",
  TOUT_TV: "TV timeout",
  CCH: "Coach's challenge",
  JB: "Jump ball",
  B: "Bench technical foul",
  C: "Coach technical foul",
  EG: "End of game",
};
/** Every play type `pbpRows` names; any other type is shown as its description with "code X". */
export const NAMED_PLAY_TYPES = new Set([
  ...Object.keys(shotWords),
  ...Object.keys(foulWords),
  ...Object.keys(titles),
  ...["IN", "OUT", "AG", "FV", "RV", "TO", "ST", "D", "O", "AS", "BP", "EP"],
]);

// A late assist can interrupt an unrelated action. Move only an exact match before grouping adjacent plays.
function withBasketAssists(plays) {
  const baskets = new Map();
  const assists = new Map();
  for (const play of plays) {
    if (!play.team || (!madeFieldGoal.has(play.type) && play.type !== "AS")) continue;
    const at = elapsedSeconds(play);
    if (at === undefined) continue;
    const key = `${play.period}:${play.team}:${at}`;
    if (madeFieldGoal.has(play.type)) baskets.set(key, play);
    else if (!play.score && baskets.has(key)) {
      assists.set(baskets.get(key), play);
      baskets.delete(key);
    }
  }
  if (!assists.size) return plays;
  const paired = new Set(assists.values());
  return plays.flatMap(p => paired.has(p) ? [] : assists.has(p) ? [p, assists.get(p)] : [p]);
}

// Sort whole actions so a small clock discrepancy cannot split a turnover and steal.
// Untimed rows keep their slots. Period markers belong at the edges even if a correction arrived after the buzzer.
export function clockOrder(rows) {
  const time = row => {
    const type = row.plays[0].type;
    if (type === "BP") return -Infinity;
    if (type === "EP" || type === "EG") return Infinity;
    return elapsedSeconds(row);
  };
  const entries = rows.map(row => ({ row, period: periodNumber(row.period), at: time(row) }));
  const timed = entries.filter(entry => entry.at !== undefined);
  timed.sort((a, b) => a.period - b.period || a.at - b.at);
  let next = 0;
  return entries.map(({ row, at }) => at === undefined ? row : timed[next++].row);
}

/** One action from the play at `i`, taking along the plays recorded with it; `used` marks plays already shown. */
function build(plays, i, used, counts) {
  const p = plays[i];
  const next = (k = 1) => (used.has(i + k) ? undefined : plays[i + k]);
  const take = (...ks) => ks.forEach((k) => used.add(i + k));
  const t = p.type;

  if (isSub(p)) {
    const group = [p];
    let k = 1;
    for (; plays[i + k] && isSub(plays[i + k]) && plays[i + k].team === p.team && plays[i + k].period === p.period && plays[i + k].clock === p.clock; k++)
      group.push(plays[i + k]);
    take(...Array.from({ length: k - 1 }, (_, j) => j + 1));
    const ins = group.filter((g) => g.type === "IN"),
      outs = group.filter((g) => g.type === "OUT");
    if (ins.length === 1 && outs.length === 1) return { plays: group, parts: [name(ins[0]), " in for ", name(outs[0])], detail: "" };
    const list = (label, ps) =>
      ps.length ? [label, ...ps.flatMap((x, j) => (j ? [", ", name(x)] : [name(x)]))] : [];
    return { plays: group, parts: [...list("In: ", ins), ...(ins.length && outs.length ? ["; "] : []), ...list("Out: ", outs)], detail: "" };
  }

  if (madeFieldGoal.has(t)) {
    const a = next();
    if (a?.type === "AS" && pairs(p, a, true)) {
      take(1);
      return { plays: [p, a], parts: [name(p), ` ${shotWords[t]} · assist `, name(a)], detail: join(shotDetail(p), nth(a, "assist")) };
    }
  }
  if (shotWords[t]) {
    // A missed shot with its block: the shooter's "shot blocked" and the blocker's "block", in either order.
    const ag = next();
    if (missedFieldGoal.has(t) && ag?.type === "AG" && ag.playerId === p.playerId && pairs(p, ag, true)) {
      const fv = next(2);
      if (fv?.type === "FV" && pairs(ag, fv, false)) {
        take(1, 2);
        return { plays: [p, ag, fv], actor: fv, parts: [name(fv), " blocks ", name(p), t === "3FGA" ? "'s three" : "'s two"], detail: nth(fv, "block") };
      }
      take(1);
      return { plays: [p, ag], parts: [name(p), "'s ", t === "3FGA" ? "three" : "two", " is blocked"], detail: shotDetail(p) };
    }
    return { plays: [p], parts: [name(p), ` ${shotWords[t]}`], detail: shotDetail(p) };
  }
  if (t === "AG" || t === "FV") {
    const o = next();
    if (o && o.type === (t === "AG" ? "FV" : "AG") && pairs(p, o, false)) {
      take(1);
      const [shooter, blocker] = t === "AG" ? [p, o] : [o, p];
      return { plays: [p, o], actor: blocker, parts: [name(blocker), " blocks ", name(shooter)], detail: nth(blocker, "block") };
    }
    return t === "FV"
      ? { plays: [p], parts: [name(p), " blocks a shot"], detail: nth(p, "block") }
      : { plays: [p], parts: [name(p), "'s shot is blocked"], detail: "" };
  }

  if (fouls.has(t) || t === "RV") {
    const o = next();
    const foul = fouls.has(t) ? p : o && fouls.has(o.type) ? o : undefined;
    const drawn = t === "RV" ? p : o?.type === "RV" ? o : undefined;
    if (foul && drawn && o && pairs(p, o, false)) {
      take(1);
      return { plays: [p, o], actor: foul, parts: [name(foul), ` ${foulWords[foul.type][0]} `, name(drawn)], detail: foulDetail(foul) };
    }
    if (t === "RV") return { plays: [p], parts: [name(p), " draws a foul"], detail: nth(p, "foul drawn") };
    return { plays: [p], parts: [name(p), ` ${foulWords[t][1]}`], detail: foulDetail(p) };
  }

  if (t === "TO" || t === "ST") {
    const o = next();
    const turnover = t === "TO" ? p : o?.type === "TO" ? o : undefined;
    const steal = t === "ST" ? p : o?.type === "ST" ? o : undefined;
    if (turnover && steal && o && pairs(p, o, false)) {
      take(1);
      const from = turnover.player ? [" steals it from ", name(turnover)] : [" steals it"];
      return { plays: [p, o], actor: steal, parts: [name(steal), ...from], detail: nth(steal, "steal") };
    }
    if (t === "ST") return { plays: [p], parts: [name(p), " steals the ball"], detail: nth(p, "steal") };
    return { plays: [p], parts: p.player ? [name(p), " turns it over"] : ["Team turnover"], detail: nth(p, "turnover") };
  }

  if (t === "D" || t === "O") {
    const kind = t === "O" ? "offensive rebound" : "defensive rebound";
    if (!p.player) return { plays: [p], parts: [t === "O" ? "Team offensive rebound" : "Team rebound"], detail: "" };
    return { plays: [p], parts: [name(p), t === "O" ? " grabs an offensive rebound" : " grabs the rebound"], detail: nth(p, kind) };
  }
  if (t === "AS") return { plays: [p], parts: ["Assist by ", name(p)], detail: nth(p, "assist") };
  if (t === "BP") return { plays: [p], parts: [`Start of ${p.period}`], detail: "" };
  if (t === "EP") return { plays: [p], parts: [`End of ${p.period}${p.period === "Q2" ? " · Halftime" : ""}`], detail: "" };
  if (titles[t]) {
    const n = counts.get(p.id) ?? count(p);
    const detail = (t === "TOUT" || t === "CCH") && n ? `${ordinal(n)} ${t === "TOUT" ? "timeout" : "challenge"}` : "";
    return { plays: [p], parts: p.player && (t === "JB" || t === "B") ? [titles[t], " · ", name(p)] : [titles[t]], detail };
  }
  return { plays: [p], parts: [p.description || "Game event"], detail: p.type ? `code ${p.type}` : "" };
}

const tagFor = {
  lead: (m) => m.title,
  foulout: () => "Fouled out",
  technical: () => "Technical",
  timeout: (m) => (m.play.type === "TOUT_TV" ? "" : "Timeout"),
  challenge: () => "Challenge",
};

/**
 * Plays as readable rows in play order: plays recorded for one action share a row (a basket and its assist, a foul and
 * the foul drawn, a turnover and the steal, a missed shot and its block, a substitution's ins and outs). Every play is
 * in exactly one row. Run tags follow the revealed plays, which can trail the full list of moments during a burst.
 * Timeouts and challenges are numbered by their team's game total.
 */
export function pbpRows(feed, moments) {
  const plays = withBasketAssists(feed);
  const tags = new Map();
  for (const m of moments) {
    const tag = tagFor[m.kind]?.(m);
    if (tag) tags.set(m.play.id, [...(tags.get(m.play.id) ?? []), tag]);
  }
  const rows = [];
  const used = new Set();
  const gaps = historyGaps(plays);
  const counts = gameCounts(plays, gaps);
  const run = currentRunTag(plays, gaps);
  if (run) tags.set(run.id, [...(tags.get(run.id) ?? []), run.text]);
  let score = [0, 0];
  for (let i = 0; i < plays.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const b = build(plays, i, used, counts);
    const main = b.plays[0];
    const actor = b.actor ?? main;
    const rowTags = b.plays.flatMap((p) => tags.get(p.id) ?? []);
    const scored = [...b.plays].reverse().find((p) => p.score)?.score ?? null;
    if (b.plays.some(p => gaps.has(p))) score = null;
    const gained = scored && score ? scored[0] - score[0] + scored[1] - score[1] : 0;
    if (scored) score = scored;
    const basket = gained > 0 || b.plays.some(p => madeFieldGoal.has(p.type) || p.type === "FTM");
    const game = !main.team && ["BP", "EP", "EG"].includes(main.type);
    rows.push({
      id: main.id,
      plays: b.plays,
      period: main.period,
      clock: main.clock,
      team: actor.team,
      level: game ? "game" : basket ? "score" : rowTags.length ? "moment" : "routine",
      parts: b.parts,
      detail: b.detail,
      score: scored,
      gained,
      tags: [...new Set(rowTags)],
    });
  }
  return rows;
}

/** A key moment (for the "Key moments" choice) as a readable row; its texts already carry TV codes. */
export function momentPbpRow(m) {
  return {
    id: m.id,
    plays: [m.play],
    period: m.play.period,
    clock: m.play.clock,
    team: m.kind === "lead" ? "" : m.play.team,
    level: m.kind === "period" ? "game" : m.kind === "score" || m.kind === "freethrow" ? "score" : "moment",
    parts: [m.title],
    detail: m.detail,
    score: m.score,
    gained: 0,
    tags: m.tags ?? [],
  };
}

/**
 * Each period's points (from the running score), the score after its last scoring play, and whether it has ended, in
 * order of first appearance. The feed sometimes records a play after the next period has begun, so periods are keyed
 * by name, not by runs of plays.
 */
export function periodDividers(plays) {
  const byPeriod = new Map();
  const gaps = historyGaps(plays);
  let score = [0, 0],
    known = 0; // the period of the last reported score
  for (const p of plays) {
    if (gaps.has(p)) {
      score = null;
      // The missing points can belong to any period since then.
      for (const d of byPeriod.values()) if (periodNumber(d.period) >= known) d.points = d.end = null;
    }
    let d = byPeriod.get(p.period);
    if (!d) {
      d = { period: p.period, points: score ? [0, 0] : null, end: score, ended: false };
      byPeriod.set(p.period, d);
    }
    if (!score) {
      d.points = null;
      d.end = null;
    }
    if (p.score) {
      if (d.points) d.points = [d.points[0] + p.score[0] - score[0], d.points[1] + p.score[1] - score[1]];
      score = p.score;
      known = periodNumber(p.period);
      d.end = [...score];
    }
    if (p.type === "EP" || p.type === "EG") d.ended = true;
  }
  return [...byPeriod.values()];
}

/** The play-by-play's Show choices, one at a time. "Key moments" rows come from `momentPbpRow`, so here it keeps all. */
export const PBP_SHOWS = ["All", "Key moments", "Scoring", "Shots", "Fouls", "Turnovers"];

const shotTypes = new Set([...madeFieldGoal, ...missedFieldGoal, "FTM", "FTA", "AG", "FV"]);
const foulTypes = new Set([...fouls, "RV", "B", "C"]);
const turnoverTypes = new Set(["TO", "ST"]);
const kindOf = {
  Scoring: (r) => r.level === "score",
  Shots: (r) => r.plays.some((p) => shotTypes.has(p.type)),
  Fouls: (r) => r.plays.some((p) => foulTypes.has(p.type)),
  Turnovers: (r) => r.plays.some((p) => turnoverTypes.has(p.type)),
};
/** A row's readable text, for search: its sentence and detail. */
export const pbpText = (r) => `${r.parts.map((p) => (typeof p === "string" ? p : p.name)).join("")} ${r.detail}`;

/**
 * The newest play as one line for the pinned score bar, "Q4 · 3:12 · RMB · Llull 3PT made · 15 pts": the last readable
 * row (so a basket and its assist read as one), its period, short clock, team (shown through `team`, for TV codes),
 * and text. Null before the first play.
 */
export function latestPlayText(plays, team) {
  const r = pbpRows(plays, []).at(-1);
  if (!r) return null;
  const sentence = r.parts.map((p) => (typeof p === "string" ? p : p.name)).join("");
  return [r.period, shortClock(r.clock), r.team && team(r.team), sentence, r.detail].filter(Boolean).join(" · ");
}

/**
 * Rows kept by a Show choice, a team (club code; empty for both, and game events with no team always stay), and a
 * search over sentence and detail, ignoring case. No choice keeps every row.
 */
export function filterPbpRows(rows, { show = "All", team = "", search = "" }) {
  const kind = kindOf[show];
  const needle = search.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!kind || kind(r)) &&
      (!team || r.team === "" || r.team === team) &&
      (!needle || pbpText(r).toLowerCase().includes(needle)),
  );
}

/** The Play-by-play tab's choices: a period (null for all), Show, team (club code, empty for both), search, and order. */

/** The tab's starting choices: key moments of the whole game, both teams, newest first (most readers want the key moments). */
export const NO_PBP_FILTER = { period: null, show: "Key moments", team: "", search: "", oldest: false };
