import type { LivePool } from "../src/live/storage/postgres";
import { PRIMARY_KEYS, type TableName } from "../src/live/storage/rows";

type Stored = Record<string, any>;

// The live tables in memory, enough to run the real session, diff, lease and restore without a database.
export function memoryPool() {
  const tables: Record<string, Map<string, Stored>> = {};
  const table = (name: string) => (tables[name] ??= new Map());
  const stats = { writes: 0, queries: 0, leases: 0, leased: false, failWrites: false, down: false };
  const names = (list: string) => [...list.matchAll(/"(\w+)"/g)].map(m => m[1]);
  const query = async (sql: string | { text: string; values: unknown[] }, params?: unknown[]) => {
    if (stats.down) throw Error("Database unavailable");
    stats.queries++;
    if (typeof sql === "string") {
      const select = /^select \* from live\."(\w+)" where/.exec(sql);
      if (select) {
        const rows = [...table(select[1]).values()].filter(r => r.season === params?.[0] && r.game === params?.[1]);
        return { rows: structuredClone(rows) };
      }
      if (sql.startsWith("insert into live.collector_lease")) {
        if (stats.leased) return { rowCount: 0, rows: [] };
        stats.leased = true;
        stats.leases++;
      }
      if (sql.startsWith("delete from live.collector_lease")) stats.leased = false;
      return { rowCount: 1, rows: [] };
    }
    if (stats.failWrites) throw Error("Game write unavailable");
    const [, verb, name] = /^(insert into|delete from) "live"\."(\w+)"/.exec(sql.text)!;
    const keys = PRIMARY_KEYS[name as TableName];
    const columns = verb === "insert into" ? names(sql.text.slice(0, sql.text.indexOf(") values")).split("(")[1]) : keys;
    for (let i = 0; i < sql.values.length; i += columns.length) {
      const row = Object.fromEntries(columns.map((c, n) => [c, sql.values[i + n]]));
      const id = JSON.stringify(keys.map(k => row[k]));
      if (verb === "insert into") table(name).set(id, structuredClone(row));
      else table(name).delete(id);
    }
    if (name === "games") stats.writes++;
    return { rowCount: 1, rows: [] };
  };
  const pool = { query, connect: async () => ({ query, on() {}, off() {}, release() {} }) } as unknown as LivePool;
  return { pool, stats, table, get game() { return [...table("games").values()][0]; } };
}
