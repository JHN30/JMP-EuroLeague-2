import { liveCoverage, type LiveFixture, type ViewerDemand } from "./coverage";
import { liveGameKey } from "./game";
import { endpoints, paths, type Endpoint, type GameState } from "./model";
import { newGame, observe } from "./state";

export type Fixture = LiveFixture & { key: string };
export type TrackedGame = {
  fixture: Fixture;
  state: GameState;
};

const minute = 60_000;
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

  private effective(fixture: Fixture) {
    const updated = this.updates.get(fixture.key);
    const eligible = fixture.eligible && updated?.eligible !== false;
    const startAt = updated && Number.isFinite(updated.startAt) ? updated.startAt : fixture.startAt;
    return { ...fixture, startAt, eligible };
  }

  coverage(entry: TrackedGame, demand: Demand) {
    return liveCoverage(this.effective(entry.fixture), demand(), this.now());
  }

  private async get(url: string) {
    let httpStatus = 0;
    try {
      const response = await this.request(url, {
        redirect: "error", headers: { "Cache-Control": "no-cache" },
        signal: AbortSignal.any([this.stop.signal, AbortSignal.timeout(10_000)]),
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
    const queues = active.map(entry => {
      const { state } = entry;
      const start = this.updates.get(state.key)?.startAt ?? entry.fixture.startAt!;
      const schedule = { start: new Date(start).toISOString(), opensAt: new Date(start - 5 * minute).toISOString() };
      if (state.schedule?.start !== schedule.start) {
        state.schedule = { ...state.schedule, ...schedule };
        state.revision++;
      }
      const due = endpoints.filter(name => {
        const next = state.sources[name].nextCheckAt;
        return !next || Date.parse(next) <= this.now();
      });
      return { entry, due, busy: 0 };
    });

    const worker = async () => {
      while (!this.stop.signal.aborted) {
        const queue = queues.find(q => q.busy < 2 && q.due.length);
        if (!queue) return;
        const endpoint = queue.due.shift()!;
        const { entry } = queue;
        const allowed: readonly Endpoint[] = this.coverage(entry, demand).sources;
        if (!allowed.includes(endpoint)) continue;
        queue.busy++;
        const { state, fixture } = entry;
        const query = new URLSearchParams({ gamecode: state.game, seasoncode: this.season });
        const result = await this.get(`https://live.euroleague.net/api/${paths[endpoint]}?${query}`);
        queue.busy--;
        if (this.stop.signal.aborted && !this.halted) return;
        const at = this.now();
        observe(state, { endpoint, at, ...result });
        const source = state.sources[endpoint];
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
  }
}
