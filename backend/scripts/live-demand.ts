import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { Pool } from "pg";
import { LiveHub } from "../src/live/hub";
import { LiveSession } from "../src/live/storage/session";
import { endpoints, paths } from "../src/live/model";
import { bodies } from "./live-fixtures";

// Observe only the scratch session. Include queries inside transactions as well as pool.query.
function countSql(pool: Pool) {
  const sql = { reads: 0, writes: 0, acquisitions: 0, renewals: 0, releases: 0, other: 0 };
  let transactions = 0;
  pool.on("connect", client => {
    const query = client.query;
    client.query = new Proxy(query, {
      apply(target, self, args) {
        const text = String(args[0]?.text ?? args[0]).trim().toLowerCase();
        if (text.startsWith("begin")) transactions++;
        if (text.startsWith("commit")) transactions--;
        if (text.startsWith("select")) sql.reads++;
        else if (text.startsWith("insert into live.collector_lease")) sql.acquisitions++;
        else if (text.startsWith("update live.collector_lease")) sql.renewals++;
        else if (text.startsWith("delete from live.collector_lease")) {
          assert.equal(transactions, 0, "lease released before transaction end");
          sql.releases++;
        }
        else if (/^(insert|update|delete)/.test(text)) sql.writes++;
        else sql.other++;
        return Reflect.apply(target, self, args);
      },
    });
  });
  return sql;
}

const start = Date.parse("2026-12-23T20:00:00Z");
const keys = ["E2026:9001", "E2026:9002"];
const fixtures = keys.map(key => ({ key, startAt: start, eligible: true, finalAt: null }));

function upstream() {
  const calls: Record<string, number> = {};
  const request: typeof fetch = async input => {
    const url = new URL(String(input));
    const id = url.searchParams.get("gamecode");
    const name = endpoints.find(e => url.pathname === "/api/" + paths[e]);
    const label = name ? id + "/" + name : "schedule";
    calls[label] = (calls[label] ?? 0) + 1;
    if (name) return Response.json(bodies[name]);
    return Response.json({ data: [9001, 9002].map(gameCode => ({ gameCode, utcDate: new Date(start).toISOString() })) });
  };
  return { request, calls };
}

async function overlap(hub: LiveHub, calls: Record<string, number>, advance: (ms: number) => void) {
  await Promise.all([hub.read(keys, "score"), hub.read(keys, "score")]);
  assert.deepEqual({ ...calls }, { schedule: 1, "9001/header": 1, "9002/header": 1 });
  const open = async () => {
    await hub.read([keys[0]], "full");
    return hub.watch(keys[0], () => {});
  };
  const [leave, last] = await Promise.all([open(), open()]);
  for (const source of endpoints) assert.equal(calls["9001/" + source], 1);
  leave();
  for (const at of [14_999, 15_000, 22_499, 22_500, 30_000, 45_000]) {
    advance(at);
    await hub.read(keys, "score");
    for (const source of endpoints) {
      const interval = ["header", "boxscore", "playbyplay"].includes(source) ? 15_000 : 22_500;
      assert.equal(calls["9001/" + source], 1 + Math.floor(at / interval));
    }
    assert.equal(calls["9002/header"], 1 + Math.floor(at / 15_000));
    assert.equal(Object.keys(calls).length, 9);
  }
  last();
  console.log("Two card and two detail viewers through 45 simulated seconds", calls);
}

export async function checkDemand(port: number, password: string) {
  const pool = new Pool({ host: "127.0.0.1", port, database: "postgres", user: "live_test", password });
  const sql = countSql(pool);
  const { request, calls } = upstream();
  let now = start, catalogs = 0;
  const advance = (ms: number) => { now = start + ms; };
  const hub = new LiveHub(async () => { catalogs++; return fixtures; },
    season => new LiveSession(pool, season, request, () => now), async () => undefined, () => now);
  const memory = () => Math.round(process.memoryUsage().rss / 1024 / 1024);
  const before = memory();
  const sample = () => structuredClone({ calls, sql, catalogs });
  try {
    assert.equal(hub.status, "idle");
    assert.equal(pool.totalCount, 0);
    await overlap(hub, calls, advance);
    await wait(11_000); // Lease renewal uses wall time, not the simulated feed clock.
    const active = memory();
    assert(sql.renewals > 0 && sql.writes > 0);
    advance(104_999);
    await hub.read(keys, "score");
    assert.equal(calls["9001/boxscore"], 5);
    advance(105_000);
    await hub.pulse();
    advance(120_000);
    await hub.read(keys, "score");
    assert.equal(calls["9001/boxscore"], 5);
    advance(179_999);
    await hub.pulse();
    assert.equal(hub.status, "active");
    advance(180_000);
    await hub.pulse();
    assert.equal(hub.status, "idle");
    assert.equal(sql.releases, 1);
    const idle = sample();
    console.log("At idle after 180 simulated seconds", idle);
    advance(360_000);
    await wait(21_000);
    await hub.pulse();
    assert.deepEqual(sample(), idle);
    console.log("Scratch test process RSS in MiB", { before, active, idle: memory() });
    await Promise.all([hub.read(keys, "score"), hub.read(keys, "score")]);
    assert.equal(sql.acquisitions, 2);
    assert.equal(calls["9001/header"], idle.calls["9001/header"] + 1);
    assert.equal(calls["9001/boxscore"], 5);
    console.log("No idle work across two renewal periods. One lease on return.");
  } finally {
    await hub.close();
    await pool.end();
  }
}
