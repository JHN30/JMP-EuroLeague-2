import { liveCoverage, stopTime, type ViewerDemand } from "./coverage";
import type { Fixture } from "./collector";
import type { GameState } from "./model";
import type { LiveSession } from "./storage/session";

type Saved = { state: GameState; finalAt: number | null };
type Session = Pick<LiveSession, "snapshot" | "tick" | "close" | "status" | "effective" | "results" | "skippedHeaders">;
type Level = ViewerDemand["level"];
type Listener = (view: LiveView | null) => void;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
// The game page gives up on a saved game after 15 seconds. Answer with what is known well before that.
const PATIENCE = 4000;
// When to look for the final of a game nobody is watching, after its tip. A success stops the rest.
const CHECKS = [120, 150, 180, 300].map(minutes => minutes * MINUTE);
type Check = {
  start: number;
  next: number;
  // Quick retries after a busy lease or a failed database, before waiting for the next regular check.
  deferred: number;
  // Once the regular checks are over, one visit from this time on may repeat the search.
  visitFrom: number;
  // The session's last answer: undefined while no final is known, null once it is complete.
  result?: number | null;
};
const nextCheck = (start: number, now: number) => CHECKS.map(after => start + after).find(at => at > now) ?? Infinity;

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
// each stream remains full until its last listener leaves. Without viewers it only wakes
// for the planned checks of finished games.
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
  private checks = new Map<string, Check>();
  // Taken in the current pulse. A visitor arriving meanwhile waits for its answer.
  private checking = new Set<string>();
  private startup?: NodeJS.Timeout;
  // Reads wait for the first pass that includes their demand to show its scores.
  private passes = 0;
  private waiting: { pass: number; show: () => void }[] = [];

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
      const eligible = rows.filter(f => f.eligible && f.startAt !== null);
      this.fixtures = new Map(eligible.filter(f => f.startAt! <= this.now() + DAY).map(f => [f.key, f]));
      this.plan(eligible);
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

  // Plan from the stored schedule. A published game is no longer in it, and a moved one starts over.
  private plan(rows: Fixture[]) {
    const now = this.now();
    const checks = new Map<string, Check>();
    for (const f of rows) {
      const { startAt, eligible } = this.session?.effective(f) ?? f;
      if (!eligible || startAt === null || now >= startAt + DAY) continue;
      const known = this.checks.get(f.key);
      const first = startAt + CHECKS[0];
      checks.set(f.key, known?.start === startAt ? known
        : { start: startAt, next: Math.max(first, now), deferred: 0, visitFrom: 0 });
    }
    this.checks = checks;
    if (!this.running) this.arm();
  }

  // Plan at startup, which also catches up on games that ended while the server was down.
  async start(attempts = 5): Promise<void> {
    try { await this.catalog(); }
    catch {
      if (attempts > 1 && !this.stopped) this.startup = setTimeout(() => void this.start(attempts - 1), MINUTE).unref();
    }
  }

  // Move each due check on before trying it, so no failure can repeat one without a limit.
  private take(limit = 10) {
    const now = this.now();
    if (this.session?.status === "halted") return [];
    const due = [...this.checks].filter(([, check]) => check.next <= now)
      .sort((a, b) => b[1].deferred - a[1].deferred).slice(0, limit);
    for (const [key, check] of due) {
      this.checking.add(key);
      this.defer(check, now);
    }
    return due;
  }

  private defer(check: Check, now: number) {
    check.next = nextCheck(check.start, now);
    if (check.deferred < 3) {
      check.deferred++;
      check.next = Math.min(check.next, now + 2 * MINUTE);
    }
  }

  // The lease was busy or the database failed. A visit made meanwhile does not count, but the next one has to wait.
  private interrupted(watched: Iterable<string>, session?: Session) {
    const now = this.now();
    for (const key of this.checking) {
      const check = this.checks.get(key);
      if (check?.visitFrom === Infinity) check.visitFrom = now + 15 * MINUTE;
    }
    // A final or correction seen by a viewer may not have been saved. Look again even if they leave.
    for (const key of watched) {
      const check = this.checks.get(key);
      if (!check || session?.results.has(key) || (check.result === undefined && check.next !== Infinity)) continue;
      check.result = undefined;
      this.defer(check, now);
    }
  }

  private settle(key: string, checked: boolean, session: Session) {
    const check = this.checks.get(key);
    // Keep the bounded retry reserved by take() if the Header never got a worker.
    if (!check || session.skippedHeaders.has(key)) return;
    const now = this.now();
    const result = session.results.get(key);
    // An overtime can withdraw a final. Look for the next one.
    if (result === undefined && (checked || check.result !== undefined)) check.next = nextCheck(check.start, now);
    else if (result !== undefined) check.next = result === null || result >= check.start + DAY ? Infinity : Math.max(result, now + MINUTE);
    check.result = result;
    if (checked) check.deferred = 0;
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
    // A finished game nobody resolved yet. Every visitor waits for the same attempt.
    const unresolved = selection.filter(f => {
      const check = this.checks.get(f.key);
      // No final yet, or a retry that was due and never happened. Complete and exhausted games stay closed.
      const open = check?.result === undefined || (check.result !== null && check.result <= now);
      if (check && check.next === Infinity && open && now >= check.visitFrom) {
        check.visitFrom = Infinity;
        check.next = now;
      }
      return this.checking.has(f.key) || (!!check && check.next <= now);
    });
    const finals = active.length || unresolved.length
      ? await this.answer(active, level === "full", unresolved.length > 0) : new Map<string, LiveView>();
    if (this.stopped || disconnected()) throw new SelectionError(503);
    const views = await Promise.all(selection.map(async f => {
      const view = finals.get(f.key) ?? this.views.get(f.key);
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

  // Wait for the polled scores, and for a finished game a little longer for its details. When the feeds or
  // another game's recovery are slow, return the stored finals to serve instead. The work goes on.
  private async answer(active: Fixture[], full: boolean, unresolved: boolean) {
    const shown = new Promise<void>(show => { this.waiting.push({ pass: this.passes + 1, show }); });
    const running = this.pulse();
    let expired = false;
    let timer: NodeJS.Timeout | undefined;
    const patience = new Promise<void>(resolve => {
      timer = setTimeout(() => { expired = true; resolve(); }, PATIENCE);
    });
    const stored = new Map<string, LiveView>();
    try {
      await Promise.race(unresolved ? [running, patience] : [running, patience, shown]);
      if (full && active.some(f => this.views.get(f.key)?.phase === "final")) await Promise.race([running, patience]);
      if (!expired) return stored;
      const now = this.now();
      for (const f of active) {
        const view = this.views.get(f.key);
        // An older view says nothing about the score now. Only a final stays true.
        if (view && (view.phase === "final" || view.scheduled || (view.validAt && now - Date.parse(view.validAt) <= 45_000))) continue;
        const saved = await this.loadSaved(f, full).catch(() => undefined);
        if (saved?.finalAt == null) await running;
        else stored.set(f.key, project(f.key, f.startAt!, now, "active", saved.state,
          now >= stopTime(f.startAt!, saved.finalAt), ++this.revision, saved.finalAt));
      }
      return stored;
    } finally { clearTimeout(timer); }
  }

  private async pass() {
    let due = this.take();
    if (this.viewers().length || due.length) {
      await this.catalog();
      due = [...due.filter(([key, check]) => this.checks.get(key) === check), ...this.take(10 - due.length)];
    }
    const viewers = this.viewers();
    this.passes++;
    const keys = new Set(viewers.map(v => v.key));
    for (const [id, v] of this.demand) if (!viewers.includes(v)) this.demand.delete(id);
    for (const key of this.listeners.keys()) if (!keys.has(key)) this.emit(key, null);
    const unwatched = due.flatMap(([key]) => this.fixtures.get(key) ?? []);
    const fixtures = [...keys].map(key => {
      const f = this.fixtures.get(key)!;
      const finalAt = this.finals.get(key);
      // Only inject a restored deadline while it is open. Expired cached finals
      // must still be revalidated on ownership changes by LiveSession.
      return finalAt && this.now() < stopTime(f.startAt!, finalAt) ? { ...f, finalAt } : f;
    });
    const season = (fixtures[0] ?? unwatched[0])?.key.split(":")[0];
    if (season && season !== this.season) {
      await this.session?.close();
      this.session = this.create(season);
      this.season = season;
    }
    const session = this.session;
    if (!session) return;
    await session.tick(fixtures, this.viewers, unwatched, () => this.publish(fixtures, session));
    if (session.status === "standby" || session.status === "unavailable") {
      this.retry = this.now() + 10_000;
      this.interrupted(keys, session);
    } else {
      for (const key of keys) this.settle(key, false, session);
      for (const { key } of unwatched) {
        this.settle(key, true, session);
        // Storage now holds this final. An earlier view could still carry its old details.
        if (!keys.has(key) && session.results.has(key)) this.views.delete(key);
      }
    }
    this.publish(fixtures, session);
  }

  private publish(fixtures: Fixture[], session: Session) {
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
    this.waiting = this.waiting.filter(({ pass, show }) => {
      if (pass <= this.passes) show();
      return pass > this.passes;
    });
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
          this.interrupted([]);
          await this.session?.tick([], () => []);
          for (const key of this.listeners.keys()) this.emit(key, null);
          this.demand.clear();
          this.views.clear();
        }
      } while (this.again && !this.stopped && this.retry <= this.now());
    })().finally(() => {
      this.running = undefined;
      this.checking.clear();
      this.waiting = [];
      this.arm();
    });
    return this.running;
  }

  // One timer: every second with viewers, otherwise only when the next check is due.
  private arm() {
    clearTimeout(this.timer);
    if (this.stopped) return;
    const now = this.now();
    const next = this.demand.size ? now
      : this.session?.status === "halted" ? Infinity : Math.min(...[...this.checks.values()].map(check => check.next));
    if (next === Infinity) return;
    // A timer cannot wait longer than a 32-bit delay. Waking early only sets the next one.
    const wait = Math.min(Math.max(1000, next - now, this.retry - now), 2 ** 31 - 1);
    this.timer = setTimeout(() => void this.pulse(), wait).unref();
  }

  async close() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.startup);
    for (const key of this.listeners.keys()) this.emit(key, null);
    // Close the session first, so a pass in progress stops waiting for the feeds.
    await this.session?.close();
    await this.running;
    await this.session?.close();
  }
}
