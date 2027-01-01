import { normalize } from "./adapters";
import { regressesFinal } from "./final";
import { endpoints, emptySource, RECENT_CHECKS, type GameState, type RecordingEvent } from "./model";

export function newGame(key: string, now: number): GameState {
  const [season, game] = key.split(":");
  const sources = Object.fromEntries(endpoints.map(e => [e, emptySource()])) as GameState["sources"];
  return {
    key, season, game, mode: "live", revision: 0, sourceTime: new Date(now).toISOString(),
    phase: "waiting", sources, data: {}, halted: false,
  };
}

function periodNumber(label: string) {
  const match = /^(Q|OT)(\d+)$/.exec(label);
  return match ? Number(match[2]) + (match[1] === "OT" ? 4 : 0) : 0;
}

function phase({ header, playbyplay }: GameState["data"]): GameState["phase"] {
  if (!header) return "waiting";
  const elapsed = Number(header.elapsed.split(":")[0]);
  const tied = header.score[0] === header.score[1];
  // EG can arrive while Header still holds a break score. Confirm the result
  // only from a non-live Header through regulation, leaving ties for overtime.
  const regulationPlayed = Number.isSafeInteger(elapsed) && elapsed >= 40 && /^\d+(?::[0-5]\d)?$/.test(header.elapsed);
  if (!header.live && !tied && regulationPlayed) return "final";
  // EG leads the Header, except beside a tie, which no game ends with, or once the Header names a later period.
  // Score-only viewers can keep an old EG through overtime and a corrected final.
  const reached = periodNumber(header.period);
  if (playbyplay?.ended && !tied && playbyplay.plays.some(p => p.type === "EG" && periodNumber(p.period) >= reached)) {
    return "finalizing";
  }
  if (!header.period && elapsed === 0 && header.score.every(n => !n) && !playbyplay?.plays.some(p => p.type !== "BP")) {
    return "pregame";
  }
  return "in-progress";
}

// Invalid replies update diagnostics only. Replacing the entire normalized source handles corrections.
export function observe(game: GameState, event: RecordingEvent) {
  const { endpoint, httpStatus } = event;
  const source = game.sources[endpoint];
  const at = new Date(event.at).toISOString();
  source.checkedAt = at;
  source.httpStatus = httpStatus;
  source.total++;
  if (httpStatus === 403 || httpStatus === 429) {
    game.halted = true;
    source.status = "blocked";
  } else if (httpStatus !== 200 || event.error) {
    source.status = "error";
  } else if (event.data == null) {
    source.status = "empty";
  } else {
    try {
      const previous = game.data[endpoint];
      const value = normalize(endpoint, event.data, previous);
      if (regressesFinal(game, endpoint, value)) throw Error("Detail contradicts confirmed result");
      if (JSON.stringify(previous) !== JSON.stringify(value)) {
        Object.assign(game.data, { [endpoint]: value });
        source.changedAt = at;
      }
      source.validAt = at;
      source.status = "ok";
      source.failures = 0;
    } catch {
      source.status = "error";
    }
  }
  if (source.status !== "ok") {
    source.failures++;
    source.failed++;
  }
  const outcome = source.status === "ok" ? (source.changedAt === at ? "changed" : "unchanged") : source.status;
  source.recent.push({ outcome, at });
  if (source.recent.length > RECENT_CHECKS) source.recent.shift();
  game.sourceTime = at;
  game.phase = phase(game.data);
  game.revision++;
}
