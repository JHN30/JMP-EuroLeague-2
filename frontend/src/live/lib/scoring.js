import { breakPeriod, periodColumns, periodNumber, periodScore, runningScores } from "./quarters.js";

export const basketPoints = new Map([["2FGM", 2], ["3FGM", 3], ["FTM", 1]]);

// After missing periods, an unresolved basket or an impossible jump, the
// next reported score establishes a new baseline for measuring gains.
export function historyGaps(plays) {
  const gaps = new Set();
  let period = 0, score = [0, 0];
  for (const play of plays) {
    const next = periodNumber(play.period);
    const expected = basketPoints.get(play.type);
    const missingBasket = !play.score && expected !== undefined;
    if (next > period + 1 || missingBasket) {
      gaps.add(play);
      score = null;
    }
    period = next;
    if (!play.score) continue;
    if (score) {
      const home = play.score[0] - score[0], away = play.score[1] - score[1];
      const wrongGain = expected !== undefined && home + away !== expected;
      if (wrongGain || home < 0 || away < 0 || home > 3 || away > 3 || (home && away)) gaps.add(play);
    }
    score = play.score;
  }
  return gaps;
}

// Header can go final while the last valid play feed still stops in an earlier period.
export function hasFinalPlay(plays, score) {
  const last = plays.at(-1);
  if (!last || periodNumber(last.period) < 4) return false;
  if (last.type !== "EG" && !/^0?0:00$/.test(last.clock)) return false;
  const recorded = lastScoringPlay(plays)?.score;
  return !!recorded && (!score || (recorded[0] === score[0] && recorded[1] === score[1]));
}

/**
 * Header owns the final score. While the game is in progress, use the most advanced score any feed reports.
 * The feeds come through a CDN cache of varying age, and in the recorded games
 * each of them is sometimes alone ahead (BoxScore most often), so the highest total wins; on equal totals BoxScore,
 * then Play-by-Play, then Header, then Evolution, so a corrected split from the freshest feed shows.
 */
export function currentScore(data, phase) {
  if (phase === "final" && data.header) return data.header.score;
  const box = data.boxscore,
    evolution = data.evolution;
  const candidates = [
    box?.length === 2 ? ([box[0].totals.points, box[1].totals.points]) : undefined,
    lastScoringPlay(data.playbyplay?.plays)?.score ?? undefined,
    data.header?.score,
    evolution?.minutes.length ? ([evolution.home.at(-1) ?? 0, evolution.away.at(-1) ?? 0]) : undefined,
  ];
  let best;
  for (const s of candidates) if (s && (!best || s[0] + s[1] > best[0] + best[1])) best = s;
  return best;
}

/**
 * The period the period tables count as current: the scoreboard's, or during a break the one just played, whose final
 * score it still shows. It names none in the first moments of a game either. Without a scoreboard it is the latest
 * play's. Play-by-Play's own current period is not used: during a break it already names the next one.
 */
export function currentPeriod({ data, ...view }) {
  const board = data.header ?? view;
  const opening = /^0?0:/.test(board.elapsed) ? "Q1" : undefined;
  return board.period || breakPeriod(board) || opening || data.playbyplay?.plays.at(-1)?.period;
}

const samePoints = (a, b) => a[0] === b[0] && a[1] === b[1];

/** The score when period `n` ended. Null unless its end or a later basket shows that the plays have all its points. */
function scoreAfter(plays, n) {
  const gaps = historyGaps(plays);
  let score = null, ended = false;
  for (const play of plays) {
    const period = periodNumber(play.period);
    if (period < n) continue;
    if (period > n) {
      if (gaps.has(play)) return null;
      if (play.score) return score;
      continue;
    }
    if (play.score || gaps.has(play)) score = play.score;
    if (play.type === "EP" || play.type === "EG") ended = true;
  }
  return ended ? score : null;
}

/**
 * The box score as period tables show it next to `score`: each team's total is the score, and the current `period`
 * is the score minus the earlier periods. A faster feed can be ahead of the box score, and the box score's own period
 * points (ByQuarter) trail its team totals in about one snapshot in six, so the periods otherwise would not add up.
 *
 * The box score can also stop before a period ends. Its periods are complete up to the last one it has reached. That one
 * and any later one need the same total as `score`, or `plays` that go past their end. Without either their points are
 * unknown (null), and the difference belongs to no period.
 *
 * The box score can also be the first to reach the next period. The table then waits there for `score`.
 */
export function reconcileBox(box, score, period, plays = []) {
  if (box?.length !== 2 || !score) return box;
  const n = periodNumber(period);
  const columns = periodColumns(box);
  const sums = runningScores(box, columns.map(column => column.key));
  // The box score lists an overtime once it has begun.
  const reached = Math.max(0, ...columns.filter(column => column.n > 4 || box.some(team => team.quarters[column.key] > 0)).map(column => column.n));
  // The score when period `k` ended, then the points in `k` when it stood at `end`. Null when nothing received proves them.
  const after = k => {
    if (k === 0) return [0, 0];
    if (k < reached) return sums[k - 1];
    return sums[k - 1] && samePoints(sums[k - 1], score) ? sums[k - 1] : scoreAfter(plays, k);
  };
  const points = (k, end) => {
    const start = after(k - 1);
    const gained = start && end && end.map((p, i) => p - start[i]);
    return gained?.every(p => p >= 0) ? gained : null;
  };
  const settled = new Map();
  // Without a current period the box score's last one can still be running. Neither its own total nor an older score
  // says anything about it.
  const newer = sums[reached - 1] && score[0] + score[1] > sums[reached - 1][0] + sums[reached - 1][1] &&
    !samePoints(box.map(team => team.totals.points), score);
  const last = n ? n - 1 : newer ? reached : 0;
  for (const { key, n: k } of columns) {
    if (k >= reached && k <= last && periodScore(box, key)) settled.set(key, points(k, after(k)));
    if (n && k > n && k <= reached) settled.set(key, [0, 0]);
  }
  if (n && (n === 1 || sums[n - 2])) settled.set(n > 4 ? `Extra${n - 4}` : `Quarter${n}`, points(n, score));
  const teams = box.map((t, i) => {
    const changed = [...settled].filter(([key, pair]) => (pair?.[i] ?? null) !== (t.quarters[key] ?? null));
    if (!changed.length && t.totals.points === score[i]) return t;
    const quarters = changed.length ? { ...t.quarters, ...Object.fromEntries(changed.map(([key, pair]) => [key, pair?.[i] ?? null])) } : t.quarters;
    return { ...t, quarters, totals: { ...t.totals, points: score[i] } };
  });
  return teams.every((t, i) => t === box[i]) ? box : teams;
}

/** The box score with its periods settled for this game's score, and the number of the period being played. */
export function settledBox(game) {
  const plays = game.data.playbyplay?.plays ?? [];
  const score = game.score ?? currentScore(game.data, game.phase);
  // Without a scoreboard, another feed can report a newer score than the plays that name the period.
  const latest = lastScoringPlay(plays)?.score;
  const matched = game.score || (latest && score && samePoints(latest, score));
  const period = matched ? currentPeriod(game) : undefined;
  return { box: reconcileBox(game.data.boxscore, score, period, plays), period: periodNumber(period) };
}

export function lastScoringPlay(plays) {
  for (let i = (plays?.length ?? 0) - 1; i >= 0; i--) if (plays[i].score) return plays[i];
  return undefined;
}

/**
 * The play's 0-based game minute, as the Evolution feed counts them (10-minute quarters, 5-minute overtimes): minute k
 * is the span that ends at k + 1, so a play at exactly 19:00 elapsed is in minute 18. Matches all 642 scoring plays in
 * the recorded games.
 */
export function playMinute(play) {
  const period = /^(Q|OT)(\d+)$/.exec(play.period),
    clock = /^(\d+):(\d\d)$/.exec(play.clock);
  if (!period || !clock) return undefined;
  const n = Number(period[2]),
    overtime = period[1] === "OT";
  const start = overtime ? 40 + (n - 1) * 5 : (n - 1) * 10,
    length = overtime ? 5 : 10;
  const remaining = Number(clock[1]) + Number(clock[2]) / 60;
  return Math.max(start, Math.ceil(start + length - remaining) - 1);
}

/** The minute Header has reached, counted the same way. A break belongs to the last minute before it. */
export function headerMinute(header) {
  const ended = breakPeriod(header);
  return playMinute(ended ? { period: ended, clock: "00:00" } : { ...header });
}

/**
 * Extend the live series when the score is ahead. Once final, reconcile the last point to the final score.
 */
export function extendEvolution(e, score, minute, final = false) {
  if (!e?.minutes.length || !score) return e;
  const i = e.minutes.length - 1;
  const [home, away] = [e.home[i], e.away[i]];
  const update = final ? score[0] !== home || score[1] !== away : score[0] + score[1] > (home ?? 0) + (away ?? 0);
  if (!update) return e;
  if (minute !== undefined && minute > e.minutes[i])
    return { minutes: [...e.minutes, minute], home: [...e.home, score[0]], away: [...e.away, score[1]] };
  return { minutes: e.minutes, home: [...e.home.slice(0, i), score[0]], away: [...e.away.slice(0, i), score[1]] };
}

/** Unanswered points that make a run worth showing: from 5–0. */
export const RUN_POINTS = 5;
/** One side's unanswered points: 0 is home, 1 is away. */

/** The run after the score moves from `prev` to `next`; the same run when neither side gained. */
export function extendRun(run, prev, next) {
  const side = next[0] > prev[0] ? 0 : next[1] > prev[1] ? 1 : undefined;
  if (side === undefined) return run;
  return { side, points: (run?.side === side ? run.points : 0) + next[side] - prev[side] };
}

/** Only the latest uninterrupted stretch of scoring can have a live run badge. */
export function currentRun(plays, gaps = historyGaps(plays)) {
  let score = [0, 0], run = null;
  for (const play of plays) {
    if (gaps.has(play)) {
      run = null;
      score = play.score;
      continue;
    }
    if (!play.score) continue;
    const next = score && extendRun(run, score, play.score);
    score = play.score;
    if (next && next !== run) run = { ...next, playId: play.id };
  }
  return run;
}

export function currentRunTag(plays, gaps) {
  const run = currentRun(plays, gaps);
  return run?.points >= RUN_POINTS ? { id: run.playId, text: `${run.points}–0 run` } : null;
}

/**
 * Each team's biggest lead (home first), from every scored play: the largest margin it led by, the game minute of the
 * first play that reached it, and the team's points to draw it at (the chart's value at that minute when the series has
 * one, so the marker sits on the line); null when the team never led. Taken from plays, not the per-minute series: a
 * lead within a minute is gone from the series once the other team scores in the same minute.
 */
export function biggestLeads(plays, e) {
  const leads = [null, null];
  for (const p of plays ?? []) {
    const minute = playMinute(p);
    if (!p.score || minute === undefined) continue;
    const margin = p.score[0] - p.score[1];
    const side = margin > 0 ? 0 : 1;
    if (margin === 0 || Math.abs(margin) <= (leads[side]?.margin ?? 0)) continue;
    const i = e?.minutes.indexOf(minute) ?? -1;
    const points = i >= 0 ? ((side ? e.away : e.home)[i] ?? p.score[side]) : p.score[side];
    leads[side] = { margin: Math.abs(margin), minute, points };
  }
  return leads;
}

/** Largest rise shown as a scoring badge: one basket. A bigger jump is joining late, seeking, or several baskets. */
export const MAX_GAIN = 3;

/** Per team, the points scored between two reported scores when that is one basket (1 to 3), else null. */
export function scoreGains(prev, next) {
  if (!prev || !next) return [null, null];
  const gain = (i) => {
    const d = next[i] - prev[i];
    return d >= 1 && d <= MAX_GAIN ? d : null;
  };
  return [gain(0), gain(1)];
}
