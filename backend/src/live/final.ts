import { endpoints, type Endpoint, type GameState } from "./model";

const MINUTE = 60_000;
const details = endpoints.filter(name => name !== "header");
// Waits after each incomplete attempt. The count belongs to one result and is saved with it, so a restart cannot renew it.
const RETRY_AFTER = [2, 10, 30, 90].map(minutes => minutes * MINUTE);

// A stored or fetched feed can be valid on its own and still describe an earlier moment of the game.
function agrees({ header, boxscore, playbyplay, points, evolution }: GameState["data"], name: Endpoint) {
  if (!header) return false;
  const [home, away] = header.score;
  switch (name) {
    case "boxscore":
      return boxscore?.length === 2 && boxscore.every((team, i) => team.players.length > 0 && team.totals.points === header.score[i]);
    case "playbyplay": {
      const last = playbyplay?.plays.filter(play => play.score).at(-1)?.score;
      return !!playbyplay?.ended && !!last && last[0] === home && last[1] === away;
    }
    case "points": {
      if (!points || points.reduce((sum, shot) => sum + shot.points, 0) !== home + away) return false;
      const { homeCode, awayCode } = header;
      if (!homeCode || !awayCode || homeCode === awayCode) return true;
      // Older feeds can lack a team code. Use the combined total when attribution is incomplete.
      let homePoints = 0;
      for (const shot of points) {
        if (shot.team === homeCode) homePoints += shot.points;
        else if (shot.points && shot.team !== awayCode) return true;
      }
      return homePoints === home;
    }
    case "evolution": return evolution?.home.at(-1) === home && evolution.away.at(-1) === away;
    default: return true;
  }
}

// A correction can arrive from an older copy of the feed. Keep the last matching
// detail until another one agrees, or the Header itself changes the result.
export function regressesFinal(state: GameState, name: Endpoint, value: unknown) {
  const { data, capture } = state;
  return state.phase === "final" && name !== "header" && capture?.sources.includes(name) &&
    capture.result === data.header?.score.join("-") && agrees(data, name) &&
    !agrees({ ...data, [name]: value }, name);
}

// The record of one confirmed result. Details read before it, or for a corrected score, do not count.
function finalCapture(state: GameState) {
  const { header } = state.data;
  if (state.phase !== "final" || !header) return;
  const result = header.score.join("-");
  if (state.capture?.result !== result) state.capture = { result, sources: [], attempts: 0, retryAt: 0 };
  return state.capture;
}

export function noteDetail(state: GameState, name: Endpoint) {
  const capture = name === "header" ? undefined : finalCapture(state);
  if (capture && !capture.sources.includes(name)) capture.sources.push(name);
}

export function missingDetails(state: GameState): Endpoint[] {
  const capture = finalCapture(state);
  return capture ? details.filter(name => !state.data[name] || !capture.sources.includes(name) || !agrees(state.data, name)) : [];
}

// Details already read for this result that contradict it. The score itself might have been corrected.
export function contradicted(state: GameState) {
  const capture = finalCapture(state);
  return !!capture && capture.sources.some(name => !agrees(state.data, name));
}

/** When a final needs its next attempt: null once complete, Infinity when the budget is spent, undefined while not final. */
export function nextAttempt(state: GameState): number | null | undefined {
  const capture = finalCapture(state);
  if (!capture) return undefined;
  if (!missingDetails(state).length) return null;
  return capture.attempts > RETRY_AFTER.length ? Infinity : capture.retryAt;
}

export function endAttempt(state: GameState, now: number) {
  const capture = finalCapture(state);
  if (!capture) return;
  capture.retryAt = now + (RETRY_AFTER[capture.attempts] ?? 0);
  capture.attempts++;
}

// Finals saved before captures were recorded. Reuse them when every feed reaches the result.
export function acceptStoredFinal(state: GameState) {
  const { header } = state.data;
  if (state.capture || state.phase !== "final" || !header || !details.every(name => state.data[name] && agrees(state.data, name))) return;
  state.capture = { result: header.score.join("-"), sources: [...details], attempts: 0, retryAt: 0 };
}

// Take the stored details, keeping our newer Header. Another owner may have corrected them. Only what we read for the
// current score and could not save stays ours, with its attempts: a failed write must not cost it or renew its budget.
export function takeStoredDetails(state: GameState, saved: GameState) {
  const { header } = state.data;
  const result = header?.score.join("-");
  const ours = state.capture?.result === result ? state.capture : undefined;
  const stored = saved.capture?.result === result ? saved.capture : undefined;
  // A feed can be listed for this result while its totals still lag the Header.
  const unsaved = ours?.sources.filter(name => state.data[name] && (!stored?.sources.includes(name) ||
    (agrees(state.data, name) && !agrees(saved.data, name)))) ?? [];
  const kept = Object.fromEntries(unsaved.map(name => [name, state.data[name]]));
  state.data = header ? { ...saved.data, ...kept, header } : saved.data;
  if (ours) {
    state.capture = { result: ours.result, sources: [...new Set([...stored?.sources ?? [], ...unsaved])],
      attempts: Math.max(ours.attempts, stored?.attempts ?? 0), retryAt: Math.max(ours.retryAt, stored?.retryAt ?? 0) };
  } else state.capture = saved.capture;
  state.revision++;
}

export function storedCapture(value: unknown): GameState["capture"] {
  const c = value as GameState["capture"];
  if (!c || typeof c.result !== "string" || !Array.isArray(c.sources) || !Number.isSafeInteger(c.attempts) ||
      !Number.isSafeInteger(c.retryAt)) return undefined;
  return { result: c.result, sources: endpoints.filter(name => c.sources.includes(name)), attempts: c.attempts, retryAt: c.retryAt };
}
