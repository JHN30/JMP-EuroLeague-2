import { liveCoverage, stopTime, type ViewerDemand } from "./coverage";
import type { Fixture } from "./collector";
import type { GameState } from "./model";
import type { LiveSession } from "./storage/session";

type Saved = { state: GameState; finalAt: number | null };
type Session = Pick<LiveSession, "snapshot" | "tick" | "close" | "status" | "effective">;
type Level = ViewerDemand["level"];
type Listener = (view: LiveView | null) => void;
export class SelectionError extends Error {
  constructor(readonly status: 404 | 429 | 503) { super("Live selection unavailable"); }
}

function project(key: string, start: number, now: number, status: Session["status"],
  state: GameState | undefined, done: boolean, revision: number, finalAt: number | null = null) {
  const h = state?.data.header;
  if (state && (state.key !== key || (h && (h.score.length !== 2 ||
    !h.score.every(n => Number.isSafeInteger(n) && n >= 0))))) throw new SelectionError(503);
  const source = state?.sources.header;
  const opensAt = start - 300_000;
  const final = state?.phase === "final";
  const stale = !source?.validAt || now - Date.parse(source.validAt) > (final ? 150_000 : 45_000);
  // One failed check says nothing about a Header read seconds ago. A blocked feed halts the session.
  const delayed = now >= opensAt && !(done && final) && (status !== "active" || stale);
  return {
    key, revision, serverTime: now, opensAt, scheduled: now < opensAt, done, status, delayed,
    phase: state?.phase ?? "waiting",
    // A change was a successful observation. It orders a saved score but cannot satisfy freshness above.
    validAt: source?.validAt ?? source?.changedAt ?? null,
    finalAt: final ? finalAt : null,
    score: h?.score ?? null, period: h?.period ?? null, clock: h?.clock ?? null, elapsed: h?.elapsed ?? null,
    data: state?.data ?? {}, sources: state?.sources ?? {},
  };
}
export type LiveView = ReturnType<typeof project>;
export function summary({ data: _data, sources: _sources, ...score }: LiveView) { return score; }

// There is one scheduler for the whole process. Each card request is a heartbeat,
// each stream remains full until its last listener leaves. No startup work.
export class LiveHub {
  private fixtures = new Map<string, Fixture>();
  private expires = 0;
  private catalogRetry = 0;
  private loading?: Promise<void>;
  private session?: Session;
  private season?: string;
  private demand = new Map<string, ViewerDemand>();
  private listeners = new Map<string, Set<Listener>>();
  private views = new Map<string, LiveView>();
  private saved = new Map<string, Promise<Saved | undefined>>();
  private revision = 0;
  private published = new WeakMap<GameState, number>();
  private finals = new Map<string, number>();
  private running?: Promise<void>;
  private again = false;
  private timer?: NodeJS.Timeout;
  private stopped = false;
  private retry = 0;

  constructor(
    private load: (now: number) => Promise<Fixture[]>,
    private create: (season: string) => Session,
    private restore: (key: string, full: boolean, now: number) => Promise<Saved | undefined>,
    private now = Date.now,
  ) {}

  get status() { return this.retry > this.now() ? "unavailable" : this.session?.status ?? "idle"; }

  private async catalog() {
    if (this.stopped) throw new SelectionError(503);
    // Refresh eligibility on schedule, even while the collector is backing off.
    if (this.expires > this.now()) return;
    if (this.catalogRetry > this.now()) throw new SelectionError(503);
    this.loading ??= this.load(this.now()).then(rows => {
      const previous = this.fixtures;
      this.fixtures = new Map(rows.filter(f => f.eligible && f.startAt !== null).map(f => [f.key, f]));
      this.expires = this.now() + 60_000;
      for (const key of this.views.keys()) if (this.fixtures.get(key)?.startAt !== previous.get(key)?.startAt) {
        this.views.delete(key);
        this.finals.delete(key);
      }
    }).catch(() => {
      this.catalogRetry = this.now() + 10_000;
      this.retry = this.catalogRetry;
      throw new SelectionError(503);
    }).finally(() => { this.loading = undefined; });
    await this.loading;
  }

  private touch(key: string, level: Level, endedAt: number | null) {
    this.demand.set(key + level, { key, level, endedAt });
  }

  private viewers = () => [...this.demand.values()].filter(v =>
    this.fixtures.has(v.key) && (v.endedAt === null || this.now() - v.endedAt < 60_000));

  private emit(key: string, view: LiveView | null) {
    for (const send of this.listeners.get(key) ?? []) send(view);
  }

  // Reconnects always start from a complete snapshot. Register synchronously after read.
  watch(key: string, send: Listener) {
    const set = this.listeners.get(key) ?? new Set<Listener>();
    set.add(send);
    this.listeners.set(key, set);
    this.touch(key, "full", null);
    return () => {
      if (!set.delete(send) || set.size) return;
      this.listeners.delete(key);
      if (this.demand.has(key + "full")) this.touch(key, "full", this.now());
    };
  }

  private loadSaved(f: Fixture, full: boolean) {
    const id = f.key + full;
    let pending = this.saved.get(id);
    if (!pending) {
      pending = this.restore(f.key, full, this.now()).finally(() => this.saved.delete(id));
      this.saved.set(id, pending);
    }
    return pending;
  }

  private async archived(f: Fixture, full: boolean) {
    const saved = await this.loadSaved(f, full);
    return project(f.key, f.startAt!, this.now(), "idle", saved?.state, true, ++this.revision, saved?.finalAt);
  }

  async read(keys: string[], level: Level, disconnected = () => false) {
    await this.catalog();
    if (this.stopped || disconnected()) throw new SelectionError(503);
    const now = this.now();
    const selection = keys.map(key => {
      const f = this.fixtures.get(key);
      if (!f) throw new SelectionError(404);
      return f;
    });
    // A final just before the safety limit can still be in corrections after a restart.
    await Promise.all(selection.map(async f => {
      const start = (this.session?.effective(f) ?? f).startAt!;
      const limit = stopTime(start, null);
      if (now < limit || now >= stopTime(start, limit) || this.finals.has(f.key)) return;
      const saved = await this.loadSaved(f, false);
      if (saved?.finalAt != null && !this.views.has(f.key)) this.finals.set(f.key, saved.finalAt);
    }));
    if (this.stopped || disconnected()) throw new SelectionError(503);
    const active = selection.filter(f => {
      const intent = [{ key: f.key, level, endedAt: null }];
      const effective = this.session?.effective(f) ?? f;
      // A moved tip can extend the original window. Recheck the original as well so
      // the collector can discover a reinstated fixture when its schedule expires.
      const finalAt = this.finals.get(f.key) ?? null;
      return liveCoverage({ ...effective, finalAt }, intent, now).level !== "off" ||
        liveCoverage(effective, intent, now).level !== "off" || liveCoverage(f, intent, now).level !== "off";
    });
    const busy = new Set([...this.viewers().map(v => v.key), ...active.map(f => f.key)]);
    if (busy.size > 10) throw new SelectionError(429);
    for (const { key } of active) {
      if (level === "score" || !this.listeners.has(key)) this.touch(key, level, now);
    }
    if (active.length) await this.pulse();
    if (this.stopped || disconnected()) throw new SelectionError(503);
    const views = await Promise.all(selection.map(async f => {
      const view = this.views.get(f.key);
      if (active.includes(f)) {
        if (!this.fixtures.has(f.key)) throw new SelectionError(503);
        // A new game in the same batch must not hide the other games' scores.
        if (!view && this.retry > this.now()) {
          const effective = this.session?.effective(f) ?? f;
          return project(f.key, effective.startAt ?? f.startAt!, now, "unavailable", undefined, false, ++this.revision);
        }
        if (!view) throw new SelectionError(503);
        if (view.done && view.phase === "final" && level === "full" && !view.data.playbyplay) {
          const stored = await this.archived(f, true);
          return { ...view, data: { ...stored.data, ...view.data } };
        }
        return view;
      }
      if (now < f.startAt! - 300_000) return project(f.key, f.startAt!, now, "idle", undefined, false, ++this.revision);
      const stored = await this.archived(f, level === "full");
      // A failed write can leave the archive behind the last confirmed Header.
      const newer = view?.score && view.validAt && (!stored.validAt || Date.parse(view.validAt) > Date.parse(stored.validAt));
      if (!view || (stored.score && !newer)) return stored;
      return { ...view, data: { ...stored.data, ...view.data }, done: true, status: "idle" as const, delayed: view.phase !== "final" };
    }));
    // A first read can reuse a revision that was emitted to existing viewers much earlier.
    // Stamp the response after any archive reads without changing the shared stream revision.
    const serverTime = this.now();
    return views.map(view => view.serverTime === serverTime ? view : { ...view, serverTime });
  }

  private async pass() {
    if (this.viewers().length) await this.catalog();
    const viewers = this.viewers();
    const keys = new Set(viewers.map(v => v.key));
    for (const [id, v] of this.demand) if (!viewers.includes(v)) this.demand.delete(id);
    for (const key of this.listeners.keys()) if (!keys.has(key)) this.emit(key, null);
    const fixtures = [...keys].map(key => {
      const f = this.fixtures.get(key)!;
      const finalAt = this.finals.get(key);
      // Only inject a restored deadline while it is open. Expired cached finals
      // must still be revalidated on ownership changes by LiveSession.
      return finalAt && this.now() < stopTime(f.startAt!, finalAt) ? { ...f, finalAt } : f;
    });
    const season = fixtures[0]?.key.split(":")[0];
    if (season && season !== this.season) {
      await this.session?.close();
      this.session = this.create(season);
      this.season = season;
    }
    const session = this.session;
    if (!session) return;
    await session.tick(fixtures, this.viewers);
    if (session.status === "standby" || session.status === "unavailable") this.retry = this.now() + 10_000;
    for (const f of fixtures) {
      const entry = session.snapshot(f);
      if (entry) {
        if (entry.fixture.finalAt === null) this.finals.delete(f.key);
        else this.finals.set(f.key, entry.fixture.finalAt);
      }
      const effective = session.effective(f);
      const start = effective.startAt ?? f.startAt!;
      const finalAt = this.finals.get(f.key);
      const done = session.status === "halted" || !effective.eligible ||
        this.now() >= stopTime(start, finalAt ?? null);
      const old = this.views.get(f.key);
      // A new collector may have an empty game until its first successful Header.
      const view = old?.score && (!entry || (entry.state.key === f.key && !entry.state.data.header)) && effective.eligible &&
        old.opensAt === start - 300_000 && this.now() >= old.opensAt
        ? { ...old, serverTime: this.now(), revision: this.revision + 1, status: session.status, done, delayed: !(done && old.phase === "final") }
        : project(f.key, start, this.now(), session.status, effective.eligible && this.now() >= start - 300_000 ? entry?.state : undefined,
          done, this.revision + 1, entry?.fixture.finalAt);
      if (!old || old.done !== done || old.delayed !== view.delayed || old.status !== view.status ||
          old.opensAt !== view.opensAt || old.scheduled !== view.scheduled || (entry && this.published.get(entry.state) !== entry.state.revision)) {
        if (entry && !view.scheduled) this.published.set(entry.state, entry.state.revision);
        this.revision++;
        const copy = structuredClone(view);
        this.views.set(f.key, copy);
        this.emit(f.key, copy);
      }
      if (done || view.scheduled) {
        this.demand.delete(f.key + "full");
        this.demand.delete(f.key + "score");
      }
    }
  }

  pulse() {
    if (this.running) { this.again = true; return this.running; }
    clearTimeout(this.timer);
    this.running = (async () => {
      do {
        this.again = false;
        if (this.retry > this.now()) break;
        try { await this.pass(); }
        catch {
          this.retry = this.now() + 10_000;
          await this.session?.tick([], () => []);
          for (const key of this.listeners.keys()) this.emit(key, null);
          this.demand.clear();
          this.views.clear();
        }
      } while (this.again && !this.stopped && this.retry <= this.now());
    })().finally(() => {
      this.running = undefined;
      if (this.demand.size && !this.stopped) {
        this.timer = setTimeout(() => void this.pulse(), Math.max(1000, this.retry - this.now()));
        this.timer.unref();
      }
    });
    return this.running;
  }

  async close() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const key of this.listeners.keys()) this.emit(key, null);
    await this.running;
    await this.session?.close();
  }
}
