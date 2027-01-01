import { randomUUID } from "node:crypto";
import { Collector, type Fixture } from "../collector";
import { nextAttempt, takeStoredDetails } from "../final";
import { endpoints, type GameState } from "../model";
import { liveCoverage, type ViewerDemand } from "../coverage";
import { restore, save, prune, RETENTION, type LivePool } from "./postgres";
import { rowsOf, type GameRows } from "./rows";

type Demand = () => readonly ViewerDemand[];
type Owned = { id: string; until: number; timer?: NodeJS.Timeout };
type Baseline = { stored: boolean; rows: GameRows | null; openedAt: number; detailed: boolean };

// A later stats write or a failed poll can move sourceTime without confirming a score.
function preferRecent(recent: GameState, stored: GameState) {
  if (!recent.data.header || !stored.data.header) return !!recent.data.header;
  const recentAt = recent.sources.header.validAt ?? recent.sources.header.changedAt;
  const storedAt = stored.sources.header.validAt ?? stored.sources.header.changedAt;
  if (recentAt || storedAt) return !!recentAt && (!storedAt || Date.parse(recentAt) >= Date.parse(storedAt));
  return Date.parse(recent.sourceTime) >= Date.parse(stored.sourceTime);
}

// The caller supplies current demand on each pass. Only the owner can poll or publish writes.
// No timer or database activity on construction or after the last active pass.
export class LiveSession {
  private owner?: Owned;
  private active?: Promise<void>;
  private baseline = new Map<string, Baseline>();
  private lastCleanup = -Infinity;
  private engine: Collector;
  private closed = false;
  // A lease change must not erase a known score, a final deadline or a source's backoff.
  private recent = new Map<string, { state: GameState; finalAt: number | null; start: number }>();
  private handedOff = new Set<string>();
  // Per confirmed final: null once its complete stats are stored, otherwise when to try again.
  readonly results = new Map<string, number | null>();
  skippedHeaders = new Set<string>();
  private lastTick = 0;
  status: "idle" | "active" | "standby" | "unavailable" | "halted" = "idle";

  constructor(
    private readonly pool: LivePool,
    private readonly season: string,
    private readonly request: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    this.engine = this.createCollector();
  }

  private createCollector(previous?: Collector) {
    return new Collector(this.season, (url, init) => {
      if (!this.owner || performance.now() >= this.owner.until) {
        this.lose();
        throw Error("Lease expired");
      }
      return this.request(url, init);
    }, this.now, previous);
  }

  effective(fixture: Fixture) { return this.engine.effective(fixture); }
  get games() { return this.engine.games; }

  snapshot(fixture: Fixture) {
    const active = this.games.get(fixture.key);
    if (active) return active;
    // Reacquiring for a different game drops expired finals from the poll queue.
    // The hub still needs the result revalidated during handoff.
    const saved = this.recent.get(fixture.key);
    if (!saved || saved.finalAt === null || saved.start !== fixture.startAt) return;
    return { state: saved.state, fixture: { ...fixture, finalAt: saved.finalAt } };
  }

  private markHandoff() {
    for (const [key, item] of this.recent) {
      if (item.finalAt !== null && this.now() < item.finalAt + 600_000) this.handedOff.add(key);
    }
  }

  private lose() {
    this.markHandoff();
    if (this.owner) clearInterval(this.owner.timer);
    this.owner = undefined;
    this.status = "unavailable";
    void this.engine.close();
  }

  private async acquire() {
    if (this.owner) return this.owner;
    const id = randomUUID();
    const until = performance.now() + 30_000;
    const result = await this.pool.query(
      `insert into live.collector_lease (id, holder, acquired_at, expires_at) values (1,$1,now(),now()+interval '30 seconds')
       on conflict (id) do update set holder=excluded.holder, acquired_at=excluded.acquired_at, expires_at=excluded.expires_at
       where live.collector_lease.expires_at <= now() returning id`, [id],
    );
    if (!result.rowCount) return;
    const owner: Owned = { id, until };
    this.owner = owner;
    this.engine = this.createCollector(this.engine);
    this.baseline.clear();
    let renewing = false;
    owner.timer = setInterval(async () => {
      if (this.owner !== owner || renewing) return;
      if (!this.active && performance.now() - this.lastTick >= 60_000) {
        this.status = "idle";
        await this.release().catch(() => { this.status = "unavailable"; });
        return;
      }
      renewing = true;
      const expiry = performance.now() + 30_000;
      try {
        const renewed = await this.pool.query(
          "update live.collector_lease set expires_at=now()+interval '30 seconds' where id=1 and holder=$1 and expires_at>now()", [id],
        );
        if (!renewed.rowCount && this.owner === owner) this.lose();
        else owner.until = expiry;
      } catch {
        if (this.owner === owner) this.lose();
      } finally { renewing = false; }
    }, 10_000);
    owner.timer.unref();
    return owner;
  }

  private async release() {
    const owner = this.owner;
    if (!owner) return;
    this.markHandoff();
    clearInterval(owner.timer);
    this.owner = undefined;
    await this.engine.close();
    await this.pool.query("delete from live.collector_lease where id=1 and holder=$1", [owner.id]);
  }

  async close() {
    this.closed = true;
    // Do not hold a shutdown for slow feeds. Whatever already arrived is still saved below.
    void this.engine.close();
    await this.active;
    await this.release().catch(() => { this.status = "unavailable"; });
  }

  // Due games are checked once without a viewer, from storage first. The caller can publish
  // the polled scores before the details of finished games are read.
  tick(fixtures: readonly Fixture[], demand: Demand, due: readonly Fixture[] = [], polled = () => {}) {
    this.lastTick = performance.now();
    return this.active ??= this.run(fixtures, demand, due, polled).catch(async () => {
      this.status = this.engine.halted ? "halted" : "unavailable";
      await this.release().catch(() => {});
    }).finally(() => { this.active = undefined; });
  }

  // Returns the stored answer to a due check, or false when it needs the lease and the feeds.
  private async storedResult(f: Fixture) {
    const saved = await restore(this.pool, f.key, true, this.now());
    const next = saved ? nextAttempt(saved.state) : undefined;
    if (!saved || next === undefined || (next !== null && next <= this.now())) return false;
    const cached = this.recent.get(f.key);
    const newer = cached && preferRecent(cached.state, saved.state);
    // A correction that failed to save still has to replace the stored result.
    if (newer && (cached.state.phase !== "final" ||
        String(cached.state.data.header?.score) !== String(saved.state.data.header?.score))) return false;
    if (newer) takeStoredDetails(cached.state, saved.state);
    else {
      const finalAt = saved.lifecycle.finalSince;
      this.recent.set(f.key, { state: saved.state, finalAt, start: f.startAt! });
      if (this.games.has(f.key)) this.games.set(f.key, { state: saved.state, fixture: { ...f, finalAt } });
      this.baseline.delete(f.key);
    }
    this.results.set(f.key, next);
    return true;
  }

  private async run(fixtures: readonly Fixture[], demand: Demand, due: readonly Fixture[], polled: () => void) {
    this.skippedHeaders.clear();
    if (this.closed || this.engine.halted) return;
    for (const [key, item] of this.recent) if (this.now() - item.start >= RETENTION) this.recent.delete(key);
    // A former owner cannot rule out overtime using its own cached final. Read once
    // only when that final would veto renewed demand. Standby is not a handoff:
    // the other owner may still change the result while the correction window is open.
    for (const f of fixtures) {
      if (!this.handedOff.has(f.key)) continue;
      const cached = this.recent.get(f.key);
      if (!cached || cached.finalAt === null || this.now() < cached.finalAt + 600_000 ||
          liveCoverage(f, demand(), this.now()).level === "off") continue;
      const saved = await restore(this.pool, f.key, true, this.now());
      if (saved && !preferRecent(cached.state, saved.state)) {
        const finalAt = saved.lifecycle.finalSince;
        this.recent.set(f.key, { state: saved.state, finalAt, start: f.startAt! });
        this.games.set(f.key, { state: saved.state, fixture: { ...f, finalAt } });
        this.baseline.delete(f.key);
      }
      if (saved?.lifecycle.finalSince == null || this.now() >= saved.lifecycle.finalSince + 600_000) {
        this.handedOff.delete(f.key);
      }
    }
    const unresolved = new Set<string>();
    for (const f of due) {
      if (this.effective(f).eligible && !await this.storedResult(f)) unresolved.add(f.key);
    }
    const watched = new Set(fixtures.map(f => f.key));
    const eligible = [...fixtures, ...due.filter(f => !watched.has(f.key))]
      .map(f => ({ ...f, finalAt: this.recent.get(f.key)?.finalAt ?? f.finalAt }))
      .filter(f => unresolved.has(f.key) || this.engine.needsWork(f, demand));
    if (!eligible.length) {
      await this.release();
      this.status = "idle";
      return;
    }
    const owner = await this.acquire();
    if (!owner) { this.status = "standby"; return; }
    if (this.closed) return;
    this.status = "active";
    if (this.now() - this.lastCleanup >= 86400_000) {
      await prune(this.pool, owner.id, this.now());
      this.lastCleanup = this.now();
    }

    const wanted = new Set(eligible.map(f => f.key));
    for (const key of this.games.keys()) {
      if (!wanted.has(key)) {
        this.games.delete(key);
        this.baseline.delete(key);
      }
    }
    for (const fixture of eligible) {
      const key = fixture.key;
      const detail = unresolved.has(key) || demand().some(v => v.key === key && v.level === "full");
      const old = this.baseline.get(key);
      if (!old || (detail && !old.detailed)) {
        const saved = await restore(this.pool, key, detail, this.now());
        const rows = saved && detail ? rowsOf(saved.state, saved.lifecycle) : null;
        const cached = this.recent.get(key);
        const reuse = cached && (!saved || preferRecent(cached.state, saved.state));
        const finalAt = reuse ? cached.finalAt : saved ? saved.lifecycle.finalSince : fixture.finalAt;
        const entry = this.engine.track({ ...fixture, finalAt }, reuse ? cached.state : saved?.state);
        if (saved && finalAt !== null) {
          for (const source of endpoints) {
            const info = entry.state.sources[source];
            const next = saved.state.sources[source].nextCheckAt;
            if (next && (!info.nextCheckAt || info.nextCheckAt < next)) info.nextCheckAt = next;
          }
        }
        // Another owner may have corrected or removed plays without changing the Header.
        // Keep our current Header and source deadlines, and of our cached details only what
        // was read for this final and never reached storage.
        if ((old || reuse) && saved) takeStoredDetails(entry.state, saved.state);
        this.handedOff.delete(key);
        this.baseline.set(key, { stored: !!saved, detailed: detail, rows, openedAt: saved?.lifecycle.openedAt ?? this.now() });
      } else this.engine.track(fixture);
    }
    if (this.owner !== owner) return;
    // Demand can grow during an await. Never request or write details before restoring their baseline.
    const ready = () => demand().filter(v => v.level === "score" || this.baseline.get(v.key)?.detailed);
    // Forget the stored answers until this pass has saved. A failure must not leave an old one standing.
    const earlier = new Map(this.results);
    for (const key of this.games.keys()) this.results.delete(key);
    // Remember which detailed requests this pass admitted, even if grace ends during I/O.
    const admitted = new Set<string>();
    await this.engine.tick(() => {
      const viewers = ready();
      for (const viewer of viewers) if (viewer.level === "full") admitted.add(viewer.key);
      return viewers;
    });
    const remember = () => {
      for (const [key, entry] of this.games) {
        this.recent.set(key, { state: entry.state, finalAt: entry.fixture.finalAt, start: entry.fixture.startAt! });
      }
    };
    remember();
    if (this.owner !== owner) return;
    polled();
    const loaded = new Set<string>();
    for (const [key, entry] of this.games) {
      const previous = this.baseline.get(key)!;
      // A Header can retract a saved final even when the detailed viewer has left.
      // Reload the complete baseline before changing a stored game from a score-only session.
      if (!previous.detailed && previous.stored) {
        if (entry.state.sources.header.checkedAt === null) continue;
        const saved = await restore(this.pool, key, true, this.now());
        if (!saved) continue;
        previous.rows = rowsOf(saved.state, saved.lifecycle);
        previous.detailed = true;
        takeStoredDetails(entry.state, saved.state);
      }
      loaded.add(key);
    }
    // A confirmed final is completed in the same pass, even if its last viewer has just left.
    if (!this.closed && !this.engine.halted) this.skippedHeaders = await this.engine.finish(loaded, unresolved, ready);
    remember();
    if (this.owner !== owner) return;
    if (this.engine.halted) this.status = "halted";
    for (const [key, entry] of this.games) {
      if (!loaded.has(key)) {
        const answer = earlier.get(key);
        if (answer !== undefined) this.results.set(key, answer);
        continue;
      }
      const previous = this.baseline.get(key)!;
      if (!Object.keys(entry.state.data).length) continue;
      // Without a detail viewer, only a confirmed final can create the first row.
      const confirmedFinal = entry.state.phase === "final" && entry.fixture.finalAt !== null && !!entry.state.data.header;
      if (!previous.stored && !admitted.has(key) && !confirmedFinal) continue;
      const next = rowsOf(entry.state, {
        collection: entry.state.phase === "final" ? "finished" : "collecting",
        finalSince: entry.fixture.finalAt, openedAt: previous.openedAt,
      });
      await save(this.pool, owner.id, previous.rows, next, this.now());
      previous.rows = next;
      previous.stored = true;
      previous.detailed = true;
      const attempt = nextAttempt(entry.state);
      if (attempt !== undefined) this.results.set(key, attempt);
    }
    if (this.engine.halted || ![...this.games.values()].some(e => this.engine.coverage(e, demand).level !== "off")) {
      await this.release();
      if (!this.engine.halted) this.status = "idle";
    }
  }
}
