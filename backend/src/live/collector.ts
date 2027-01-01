import { liveCoverage, type LiveFixture, type ViewerDemand } from "./coverage";
import { liveGameKey } from "./game";
import { contradicted, endAttempt, missingDetails, nextAttempt, noteDetail } from "./final";
import { endpoints, paths, type Endpoint, type GameState } from "./model";
import { newGame, observe } from "./state";

export type Fixture = LiveFixture & { key: string };
export type TrackedGame = {
  fixture: Fixture;
  state: GameState;
};

type Queue = { entry: TrackedGame; due: Endpoint[]; busy: number };

const minute = 60_000;
// An unattended check can find a final long after the whistle. Never date it later than any game lasts.
const LATEST_FINAL = 180 * minute;
// Finishing games shares a pass with live ones. Whatever is still missing after this waits for the next attempt.
const FINISH_LIMIT = 10_000;
const core = new Set<Endpoint>(["header", "boxscore", "playbyplay"]);

function delay(endpoint: Endpoint, failures: number, final: boolean) {
  if (final) return 2 * minute;
  const primary = core.has(endpoint);
  return Math.min(primary ? minute : 90_000, (primary ? 15_000 : 22_500) * 1.5 ** failures);
}

// Use the official schedule only to refine known fixtures. It cannot authorize another game.
function scheduleUpdates(season: string, body: unknown) {
  if (!body || typeof body !== "object" || !("data" in body) || !Array.isArray(body.data)) return null;
  const updates = new Map<string, { startAt: number; eligible: boolean }>();
  for (const row of body.data) {
    if (!row || typeof row !== "object") continue;
    const key = liveGameKey(season, row.gameCode);
    if (!key) continue;
    const startAt = typeof row.utcDate === "string" ? Date.parse(row.utcDate) : NaN;
    const eligible = !/^(cancelled|canceled|postponed)$/i.test(String(row.gameStatus ?? row.status));
    if (!eligible || Number.isFinite(startAt)) updates.set(key, { startAt, eligible });
  }
  return updates.size ? updates : null;
}

type Demand = () => readonly ViewerDemand[];

export class Collector {
  readonly games = new Map<string, TrackedGame>();
  private readonly stop = new AbortController();
  private running?: Promise<void>;
  private scheduleDue = 0;
  private scheduleFailures = 0;
  private updates = new Map<string, { startAt: number; eligible: boolean }>();
  halted: 403 | 429 | null = null;

  constructor(
    readonly season: string,
    private readonly request: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
    previous?: Collector,
  ) {
    if (previous?.season === season) {
      this.updates = previous.updates;
      this.scheduleDue = previous.scheduleDue;
      this.scheduleFailures = previous.scheduleFailures;
    }
  }

  // Called with the warehouse's eligible fixture, never a viewer-supplied start or final.
  track(fixture: Fixture, restored?: GameState) {
    const [season, code] = fixture.key.split(":");
    if (season !== this.season || liveGameKey(season, code) !== fixture.key) throw Error("Invalid live fixture");
    if (restored && restored.key !== fixture.key) throw Error("Mismatched live snapshot");
    const existing = this.games.get(fixture.key);
    if (existing) {
      existing.fixture = { ...fixture, finalAt: existing.fixture.finalAt ?? fixture.finalAt };
      return existing;
    }
    const entry = { fixture: { ...fixture }, state: restored ?? newGame(fixture.key, this.now()) };
    this.games.set(fixture.key, entry);
    return entry;
  }

  close() {
    this.stop.abort();
    return this.running;
  }

  // Consult the last schedule even between ownership periods. An unchanged postponed game
  // should not keep taking and releasing a lease while waiting for the next refresh.
  needsWork(fixture: Fixture, demand: Demand) {
    const now = this.now();
    const known = this.games.get(fixture.key);
    const current = { ...fixture, finalAt: known?.fixture.finalAt ?? fixture.finalAt };
    return liveCoverage(this.effective(current), demand(), now).level !== "off" ||
      (now >= this.scheduleDue && liveCoverage(current, demand(), now).level !== "off");
  }

  effective(fixture: Fixture) {
    const updated = this.updates.get(fixture.key);
    const eligible = fixture.eligible && updated?.eligible !== false;
    const startAt = updated && Number.isFinite(updated.startAt) ? updated.startAt : fixture.startAt;
    return { ...fixture, startAt, eligible };
  }

  coverage(entry: TrackedGame, demand: Demand) {
    return liveCoverage(this.effective(entry.fixture), demand(), this.now());
  }

  private isDue(state: GameState, name: Endpoint) {
    const next = state.sources[name].nextCheckAt;
    return !next || Date.parse(next) <= this.now();
  }

  private async get(url: string, limit = 10_000) {
    let httpStatus = 0;
    try {
      const response = await this.request(url, {
        redirect: "error", headers: { "Cache-Control": "no-cache" },
        signal: AbortSignal.any([this.stop.signal, AbortSignal.timeout(limit)]),
      });
      httpStatus = response.status;
      if (httpStatus === 403 || httpStatus === 429) {
        this.halted = httpStatus;
        this.stop.abort();
      }
      if (!response.ok) {
        await response.body?.cancel();
        return { httpStatus };
      }
      const text = await response.text();
      return { httpStatus, data: text.trim() ? JSON.parse(text) as unknown : undefined };
    } catch {
      return { httpStatus, error: "Feed unavailable" };
    }
  }

  private async refreshSchedule() {
    const result = await this.get(`https://api-live.euroleague.net/v2/competitions/E/seasons/${this.season}/games`);
    const updates = scheduleUpdates(this.season, result.data);
    if (updates) {
      // A partial schedule must not silently undo an earlier postponement.
      for (const [key, update] of updates) this.updates.set(key, update);
      this.scheduleFailures = 0;
      this.scheduleDue = this.now() + 60 * minute;
    } else {
      this.scheduleDue = this.now() + Math.min(5 * minute, 10_000 * 2 ** this.scheduleFailures++);
    }
  }

  // One shared pass. Re-read demand before each queued request so changes during I/O take effect.
  tick(demand: Demand): Promise<void> {
    return this.running ??= this.poll(demand).finally(() => { this.running = undefined; });
  }

  private async poll(demand: Demand) {
    if (this.stop.signal.aborted) return;
    const entries = [...this.games.values()];
    // Revisit a moved or postponed fixture when the cached schedule expires.
    const wanted = entries.some(entry => this.coverage(entry, demand).level !== "off" ||
      (this.now() >= this.scheduleDue && liveCoverage(entry.fixture, demand(), this.now()).level !== "off"));
    if (!wanted) return;
    if (this.now() >= this.scheduleDue) await this.refreshSchedule();

    const active = entries.filter(entry => this.coverage(entry, demand).level !== "off").slice(0, 10);
    const headers: Queue[] = [];
    for (const entry of active) {
      const { state } = entry;
      const start = this.updates.get(state.key)?.startAt ?? entry.fixture.startAt!;
      const schedule = { start: new Date(start).toISOString(), opensAt: new Date(start - 5 * minute).toISOString() };
      if (state.schedule?.start !== schedule.start) {
        state.schedule = { ...state.schedule, ...schedule };
        state.revision++;
      }
      if (this.isDue(state, "header")) headers.push({ entry, due: ["header"], busy: 0 });
    }
    // A Header can confirm the final or withdraw it for overtime. Only live details belong
    // in this pass. Final corrections share the recovery deadline after scores are published.
    await this.drain(headers, entry => this.coverage(entry, demand).level !== "off");
    const live = active.filter(entry => entry.state.phase !== "final");
    await this.drain(live.map(entry => ({
      entry, busy: 0, due: endpoints.filter(name => name !== "header" && this.isDue(entry.state, name)),
    })), entry => this.coverage(entry, demand).level === "full");
  }

  // Complete the confirmed results, with or without viewers. A due game whose result is still
  // unknown gets one Header first. Read only the details that are missing or stale.
  async finish(ready: ReadonlySet<string>, due: ReadonlySet<string>, demand: Demand) {
    const until = performance.now() + FINISH_LIMIT;
    const entries = [...this.games.values()].filter(e => ready.has(e.fixture.key) && this.effective(e.fixture).eligible);
    const pending = ({ state }: TrackedGame) => (nextAttempt(state) ?? Infinity) <= this.now();
    const unsure = entries.filter(entry => {
      const { state, fixture } = entry;
      if (!this.isDue(state, "header")) return false;
      return state.phase === "final" ? pending(entry) && contradicted(state) : due.has(fixture.key);
    });
    // Give the oldest unchecked fixture the first worker after a crowded pass.
    const lastCheck = (entry: TrackedGame) => entry.state.sources.header.checkedAt ?? "";
    unsure.sort((a, b) => lastCheck(a).localeCompare(lastCheck(b)));
    const known = new Set(unsure.filter(e => e.fixture.finalAt !== null));
    // Leave time for known results even when another game's Header hangs.
    const headerLimit = entries.some(pending) ? until - FINISH_LIMIT / 2 : until;
    const checked = await this.drain(unsure.map(entry => ({ entry, due: ["header"], busy: 0 })), () => true, headerLimit);
    const skipped = new Set<string>();
    for (const entry of unsure) {
      const { fixture } = entry;
      if (!checked.has(entry) && !known.has(entry)) skipped.add(fixture.key);
      if (fixture.finalAt !== null && !known.has(entry)) {
        fixture.finalAt = Math.min(fixture.finalAt, this.effective(fixture).startAt! + LATEST_FINAL);
      }
    }
    const open = entries.filter(pending).sort((a, b) => a.state.capture!.attempts - b.state.capture!.attempts);
    const recovering = new Set(open);
    const corrections = entries.filter(entry => entry.state.phase === "final" && !recovering.has(entry) &&
      this.coverage(entry, demand).level === "full");
    const started = await this.drain([...open, ...corrections].map(entry => {
      const { state } = entry;
      const missing = recovering.has(entry) ? missingDetails(state) : [];
      const watched = this.coverage(entry, demand).level === "full";
      const due = endpoints.filter(name => {
        if (name === "header") return false;
        // A follow-up pulse must not start another batch for feeds the deadline skipped.
        if (!state.capture!.sources.includes(name)) return missing.includes(name);
        return (watched || missing.includes(name)) && this.isDue(state, name);
      });
      // Each attempted feed gets a new deadline, even on timeout. Let skipped feeds
      // go first on retries, including after a restart, before a slow pair can block them again.
      if (missing.length && state.capture!.attempts > 0) {
        const deadline = (name: Endpoint) => state.sources[name].nextCheckAt ?? "";
        due.sort((a, b) => deadline(a).localeCompare(deadline(b)));
      }
      return { entry, busy: 0, due };
    }), entry => recovering.has(entry) || this.coverage(entry, demand).level === "full", until);
    if (this.stop.signal.aborted && !this.halted) return skipped;
    for (const entry of open) {
      if (started.has(entry)) endAttempt(entry.state, this.now());
      // A shared deadline can expire before this game gets a worker. Retry ahead of
      // the two-minute backoff without spending one of its five attempts.
      else entry.state.capture!.retryAt = this.now() + minute;
    }
    return skipped;
  }

  // At most four requests at once, two per game.
  private async drain(queues: Queue[], allowed: (entry: TrackedGame, endpoint: Endpoint) => boolean, until = Infinity) {
    const started = new Set<TrackedGame>();
    const worker = async () => {
      while (!this.stop.signal.aborted) {
        const left = Math.ceil(until - performance.now());
        if (left <= 0) return;
        const queue = queues.find(q => q.busy < 2 && q.due.length);
        if (!queue) return;
        const endpoint = queue.due.shift()!;
        const { entry } = queue;
        if (!allowed(entry, endpoint)) continue;
        started.add(entry);
        queue.busy++;
        const { state, fixture } = entry;
        const query = new URLSearchParams({ gamecode: state.game, seasoncode: this.season });
        const result = await this.get(`https://live.euroleague.net/api/${paths[endpoint]}?${query}`, Math.min(left, 10_000));
        queue.busy--;
        if (this.stop.signal.aborted && !this.halted) return;
        const at = this.now();
        observe(state, { endpoint, at, ...result });
        const source = state.sources[endpoint];
        if (source.status === "ok") noteDetail(state, endpoint);
        if (endpoint === "header" && source.status === "ok" && fixture.finalAt !== null && state.phase !== "final") {
          // A corrected tie or live overtime withdraws the final. Resume the ordinary cadence.
          fixture.finalAt = null;
          for (const name of endpoints) state.sources[name].nextCheckAt = null;
        }
        if (state.phase === "final" && fixture.finalAt === null) {
          fixture.finalAt = at;
          for (const name of endpoints) {
            const prior = state.sources[name];
            if (prior.checkedAt) prior.nextCheckAt = new Date(at + 2 * minute).toISOString();
          }
        }
        source.nextCheckAt = new Date(at + delay(endpoint, source.failures, fixture.finalAt !== null)).toISOString();
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    return started;
  }
}
