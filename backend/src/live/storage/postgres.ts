import type { Pool, PoolClient } from "pg";
import { acceptStoredFinal, storedCapture } from "../final";
import { liveGameKey } from "../game";
import { endpoints } from "../model";
import { newGame } from "../state";
import { dataFromRows, storedGame, type StoredRows } from "./restore";
import { diffRows, isEmpty, type GameRows, PRIMARY_KEYS, TABLES, type Row, type TableName } from "./rows";

export const RETENTION = 7 * 24 * 3600_000;
export type LivePool = Pick<Pool, "connect" | "query">;

async function transaction<T>(pool: LivePool, holder: string | null, run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let failed = false;
  const onError = () => { failed = true; };
  client.on("error", onError);
  try {
    await client.query(holder ? "begin" : "begin isolation level repeatable read read only");
    if (holder) {
      const result = await client.query(
        "select 1 from live.collector_lease where id=1 and holder=$1 and expires_at > clock_timestamp() for update", [holder],
      );
      if (!result.rowCount) throw Error("Live lease unavailable");
    }
    const value = await run(client);
    await client.query("commit");
    return value;
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // A broken or interrupted transaction is rolled back by discarding its connection.
    client.off("error", onError);
    client.release(failed);
  }
}

export async function restore(pool: LivePool, key: string, detail: boolean, now: number) {
  const [season, code] = key.split(":");
  if (liveGameKey(season, code) !== key) throw Error("Invalid live key");
  return transaction(pool, null, async client => {
    const read = async (table: TableName) =>
      (await client.query(`select * from live."${table}" where season=$1 and game=$2`, [season, Number(code)])).rows;
    const games = await read("games");
    if (!games.length) return null;
    const stored = storedGame(games[0]);
    const start = Date.parse(stored.schedule?.start ?? stored.updatedAt);
    if (now - start >= RETENTION) return null;
    const state = newGame(key, now);
    state.schedule = stored.schedule;
    state.phase = stored.phase;
    state.sourceTime = stored.updatedAt;
    const changedAt = games[0].correction_due?.headerChangedAt;
    if (stored.header && typeof changedAt === "string" && Date.parse(changedAt) <= Date.parse(stored.updatedAt)) {
      state.sources.header.changedAt = changedAt;
    }
    if (stored.lifecycle.finalSince !== null) {
      state.capture = storedCapture(games[0].correction_due?.capture);
      for (const name of endpoints) {
        const deadline = games[0].correction_due?.[name];
        if (typeof deadline === "string" && Number.isFinite(Date.parse(deadline))) {
          state.sources[name].nextCheckAt = deadline;
        } else if (stored.endpoints.includes(name)) {
          // Older schema rows have only the last write as evidence of a poll.
          state.sources[name].nextCheckAt = new Date(Math.max(stored.lifecycle.finalSince, Date.parse(stored.updatedAt)) + 120_000).toISOString();
        }
      }
    }
    // A final recorded by score cards alone has no child rows to restore.
    if (detail && stored.endpoints.some(name => name !== "header")) {
      const rows = { games } as StoredRows;
      for (const table of TABLES) if (table !== "games") rows[table] = await read(table);
      state.data = dataFromRows(rows);
      acceptStoredFinal(state);
    } else if (stored.header) state.data.header = stored.header;
    return { state, lifecycle: stored.lifecycle };
  });
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const target = (table: TableName) => `"live".${quote(table)}`;

/** One multi-row INSERT ... ON CONFLICT DO UPDATE for a table's new and changed rows. */
function upsertStatement(table: TableName, rows: Row[], updatedAt: Date): { text: string; values: unknown[] } {
  const columns = [...Object.keys(rows[0]!), "updated_at"];
  const keys = PRIMARY_KEYS[table];
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const start = values.length;
    for (const c of columns) values.push(c === "updated_at" ? updatedAt : row[c]);
    return `(${columns.map((_, i) => `$${start + i + 1}`).join(", ")})`;
  });
  const updates = columns.filter((c) => !keys.includes(c)).map((c) => `${quote(c)} = excluded.${quote(c)}`);
  return {
    text: `insert into ${target(table)} (${columns.map(quote).join(", ")}) values ${tuples.join(", ")} on conflict (${keys.map(quote).join(", ")}) do update set ${updates.join(", ")}`,
    values,
  };
}

/** One DELETE for a table's rows that are gone, by primary key. */
function deleteStatement(table: TableName, rows: Row[]): { text: string; values: unknown[] } {
  const keys = PRIMARY_KEYS[table];
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const start = values.length;
    for (const k of keys) values.push(row[k]);
    return `(${keys.map((_, i) => `$${start + i + 1}`).join(", ")})`;
  });
  return { text: `delete from ${target(table)} where (${keys.map(quote).join(", ")}) in (${tuples.join(", ")})`, values };
}

// Compare only against a complete, restored baseline or the last successfully committed state.
export async function save(pool: LivePool, holder: string, previous: GameRows | null, next: GameRows, now: number) {
  if (!holder) throw Error("Missing live lease");
  const empty = () => Object.fromEntries(TABLES.map(t => [t, new Map()])) as GameRows;
  const diff = diffRows(previous ?? empty(), next);
  if (isEmpty(diff)) return;
  await transaction(pool, holder, async client => {
    for (const table of TABLES) {
      const { upsert, remove } = diff[table];
      if (remove.length) await client.query(deleteStatement(table, remove));
      for (let i = 0; i < upsert.length; i += 500) {
        await client.query(upsertStatement(table, upsert.slice(i, i + 500), new Date(now)));
      }
    }
  });
}

// The lease excludes writers during the pass. Recheck age while holding each parent row.
// Includes abandoned "collecting" games left by an interrupted run.
export async function prune(pool: LivePool, holder: string, now: number) {
  if (!holder) throw Error("Missing live lease");
  await transaction(pool, holder, async client => {
    const games = await client.query("select season, game, schedule, updated_at from live.games for update");
    for (const row of games.rows) {
      const start = Date.parse(row.schedule?.start ?? row.updated_at.toISOString());
      if (!Number.isFinite(start) || now - start < RETENTION) continue;
      for (const table of [...TABLES].reverse()) {
        await client.query(`delete from live."${table}" where season=$1 and game=$2`, [row.season, row.game]);
      }
    }
  });
}
