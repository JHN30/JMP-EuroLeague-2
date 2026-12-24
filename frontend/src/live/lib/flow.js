import { hasFinalPlay, historyGaps } from "./scoring.js";
import { keyMoments } from "./moments.js";

/**
 * A team's peak lead or best run: its size and the play that reached it (period, clock, and the score after it). A run
 * also has `from`, the game time of its first basket.
 */

/** A moment in the game: period, clock, and the score then. */

/** A point on the lead tracker: a scoring play's game time, margin (home minus away), score, period, and clock. */

/**
 * A team's longest stretch of game time without a point: its length, its start and end in game seconds, and where it
 * started (the team's last score, or tip-off) and ended (its next score, or the end so far), each with the score then.
 */

/** Where the lead changed hands (`leader` is the new leader) or the game was tied, by game time. */

/** A period's start and length in seconds: 10-minute quarters, then 5-minute overtimes. */
function period(label) {
  const m = /^(Q|OT)(\d+)$/.exec(label);
  if (!m) return undefined;
  const n = Number(m[2]);
  return m[1] === "OT" ? { start: 2400 + (n - 1) * 300, length: 300 } : { start: (n - 1) * 600, length: 600 };
}

/** Game time in seconds at the play, from its period and the clock's time remaining in it. */
export function elapsedSeconds(play) {
  const p = period(play.period),
    clock = /^(\d+):(\d\d)$/.exec(play.clock);
  if (!p || !clock || Number(clock[2]) >= 60) return undefined;
  const remaining = Number(clock[1]) * 60 + Number(clock[2]);
  return remaining <= p.length ? p.start + p.length - remaining : undefined;
}

// An untimed tie still ends a run. Keep it in play-by-play, and wait for
// reliable times before measuring leads, droughts or lineup stints.
export function missingPlayTimes(plays, { substitutions = false } = {}) {
  let score = [0, 0];
  for (const play of plays) {
    const changed = play.score && (play.score[0] !== score[0] || play.score[1] !== score[1]);
    const substitution = substitutions && (play.type === "IN" || play.type === "OUT");
    if ((changed || substitution) && elapsedSeconds(play) === undefined) return true;
    if (changed) score = play.score;
  }
  return false;
}

/**
 * How far the game has run: `end` is the latest play's game time, or the end of the last period once the game is
 * final; `length` is regulation or the end of the last overtime played.
 */
export function gameSpan(plays, final) {
  let latest = 0,
    length = 2400;
  for (const play of plays) {
    const seconds = elapsedSeconds(play);
    if (seconds === undefined) continue;
    latest = Math.max(latest, seconds);
    const p = period(play.period);
    length = Math.max(length, p.start + p.length);
  }
  return { end: final && hasFinalPlay(plays) ? length : latest, length };
}

/** Why the plays cannot give the game's leads and runs yet. */
export function flowNeeds(plays, final) {
  if (missingPlayTimes(plays)) return "Waiting for scoring play times.";
  return final ? "Waiting for complete play-by-play." : "Game flow needs the earlier plays.";
}

/**
 * Lead changes and ties (counted as Key moments counts them), each team's peak lead and best run, time leading, and the
 * margin over time, all from the scoring plays. A run is consecutive points, free throws included, before the other
 * team scores; the first lead or run to reach a size keeps it.
 */
export function gameFlow(plays, final) {
  if ((final && !hasFinalPlay(plays)) || historyGaps(plays).size || missingPlayTimes(plays)) return null;
  const moments = keyMoments(plays).filter((m) => m.kind === "lead");
  const leads = [null, null],
    runs = [null, null];
  const bigRuns = [0, 0];
  const leading = { home: 0, away: 0, tied: 0 };
  const points = [{ seconds: 0, margin: 0, score: [0, 0], period: "Q1", clock: "10:00" }];
  const tipOff = { period: "Q1", clock: "10:00", score: [0, 0] };
  // Each team's last score (game time and where), for its droughts.
  const lastScored = [{ seconds: 0, at: tipOff }, { seconds: 0, at: tipOff }];
  const droughts = [null, null];
  const dry = (team, seconds, to) => {
    const gap = seconds - lastScored[team].seconds;
    if (gap > (droughts[team]?.seconds ?? 0)) droughts[team] = { seconds: gap, start: lastScored[team].seconds, end: seconds, from: lastScored[team].at, to };
  };
  let prev = [0, 0],
    run = { team: -1, size: 0, from: 0, start: tipOff },
    at = 0,
    margin = 0;
  const hold = (until) => {
    const span = Math.max(0, until - at);
    if (margin > 0) leading.home += span;
    else if (margin < 0) leading.away += span;
    else leading.tied += span;
    at = Math.max(at, until);
  };
  for (const play of plays) {
    const seconds = elapsedSeconds(play);
    if (seconds === undefined) continue;
    if (!play.score) continue;
    const moment = (team, size) => ({
      team,
      size,
      period: play.period,
      clock: play.clock,
      score: play.score,
      seconds,
    });
    for (const team of [0, 1]) {
      const gained = play.score[team] - prev[team];
      if (gained <= 0) continue;
      const at = { period: play.period, clock: play.clock, score: play.score };
      dry(team, seconds, at);
      lastScored[team] = { seconds, at };
      const before = run.team === team ? run.size : 0;
      run =
        run.team === team
          ? { ...run, size: run.size + gained }
          : { team, size: gained, from: seconds, start: { period: play.period, clock: play.clock, score: prev } };
      if (before < 6 && run.size >= 6) bigRuns[team]++;
      if (run.size > (runs[team]?.size ?? 0)) runs[team] = { ...moment(team, run.size), from: run.from, start: run.start };
    }
    hold(seconds);
    margin = play.score[0] - play.score[1];
    const leader = margin > 0 ? 0 : 1;
    if (margin !== 0 && Math.abs(margin) > (leads[leader]?.size ?? 0)) leads[leader] = moment(leader, Math.abs(margin));
    points.push({ seconds, margin, score: play.score, period: play.period, clock: play.clock });
    prev = play.score;
  }
  const { end, length } = gameSpan(plays, final);
  hold(end);
  // A drought still running counts up to the end: the last period's final buzzer once final, else the latest play.
  const latest = plays.reduce((best, p) => ((elapsedSeconds(p) ?? -1) >= (best ? (elapsedSeconds(best) ?? -1) : -1) ? p : best), null);
  if (latest && points.length > 1) {
    const at = { period: latest.period, clock: final ? "00:00" : latest.clock, score: prev };
    dry(0, end, at);
    dry(1, end, at);
  }
  const marks = moments.flatMap((m) => {
    const seconds = elapsedSeconds(m.play);
    if (seconds === undefined || !m.score) return [];
    const lead = m.score[0] - m.score[1];
    return [{ seconds, kind: m.title === "Tied" ? ("tie") : ("change"), leader: lead > 0 ? 0 : lead < 0 ? 1 : null }];
  });
  const [home, away] = runs;
  const longest = !home || !away ? (home ?? away) : away.size > home.size || (away.size === home.size && away.seconds < home.seconds) ? away : home;
  return {
    changes: moments.filter((m) => m.title === "Lead change").length,
    ties: moments.filter((m) => m.title === "Tied").length,
    leads,
    runs,
    bigRuns,
    longest,
    leading,
    points,
    droughts,
    marks,
    end,
    length,
  };
}

/**
 * The lead tracker's margin axis: gridlines every `step` points (10 once either lead passes 20, else 5), running up to
 * the home team's biggest lead and down to the away team's, each rounded up to a gridline and at least one gridline.
 */
export function flowAxis(leads) {
  const [home, away] = leads.map((l) => l?.size ?? 0);
  const step = Math.max(home, away) > 20 ? 10 : 5;
  const side = (size) => Math.max(step, Math.ceil(size / step) * step);
  return { step, top: side(home), bottom: side(away) };
}

/**
 * Which side of its bar each run label goes, in drawing units: right of the bar's end, unless that runs past `max` or
 * onto another bar or a label already placed (earlier runs first); then left of its start when that fits.
 */
export function runLabelSides(bars, min, max, gap) {
  const taken = [...bars];
  const sides = bars.map(() => "right");
  const fits = (s) => s.from >= min && s.to <= max && taken.every((t) => s.to <= t.from || s.from >= t.to);
  for (const i of bars.map((_, i) => i).sort((a, b) => bars[a].from - bars[b].from)) {
    const b = bars[i];
    const right = { from: b.to + gap, to: b.to + gap + b.width },
      left = { from: b.from - gap - b.width, to: b.from - gap };
    sides[i] = fits(right) || !fits(left) ? "right" : "left";
    taken.push(sides[i] === "right" ? right : left);
  }
  return sides;
}
