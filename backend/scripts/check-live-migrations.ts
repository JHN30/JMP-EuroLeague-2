import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const port = Number(process.env.LIVE_SCRATCH_PORT);
const password = process.env.LIVE_SCRATCH_PASSWORD;
assert(Number.isInteger(port) && port >= 49152 && port <= 65535 && password, "Use a disposable loopback cluster");
const connection = { host: "127.0.0.1", port, user: "live_test", password };
const url = `postgresql://live_test:${encodeURIComponent(password)}@127.0.0.1:${port}/`;

async function run(database: string) {
  const { stdout } = await promisify(execFile)(process.execPath, [resolve("dist/db/migrate-live.js")], {
    cwd: tmpdir(),
    env: {
      ...process.env, DOTENV_CONFIG_QUIET: "true",
      DB_TARGET: "local", LOCAL_DB_URL: url + database, LOCAL_DB_SCHEMA: "gold",
      DB_URL: "invalid", PORT: "3000", FRONTEND_URL: "http://localhost:5173",
    },
  });
  return stdout.trim();
}

// Seed through the demo's last migration using Drizzle's own journal writer.
async function seedDemo(pool: Pool) {
  const folder = await mkdtemp(join(tmpdir(), "live-demo-migrations-"));
  try {
    const journal = JSON.parse(await readFile("drizzle/live/meta/_journal.json", "utf8"));
    journal.entries = journal.entries.slice(0, 5);
    await mkdir(join(folder, "meta"));
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    for (const { tag } of journal.entries) {
      const source = await readFile(`drizzle/live/${tag}.sql`, "utf8");
      await writeFile(join(folder, `${tag}.sql`), source.replaceAll("\r\n", "\n"));
    }
    await migrate(drizzle(pool), { migrationsFolder: folder, migrationsSchema: "live" });
    await pool.query("insert into live.games (season, game, phase, updated_at, home_score) values ('E2026', 1, 'final', now(), 82)");
  } finally {
    await rm(folder, { recursive: true });
  }
}

async function check() {
  const fresh = new Pool({ ...connection, database: "postgres" });
  const demo = new Pool({ ...connection, database: "live_migration_test" });
  try {
    assert.equal((await fresh.query("select to_regnamespace('live') as existing")).rows[0].existing, null);
    await fresh.query("create database live_migration_test");
    await fresh.query("create schema gold; create table gold.guard as select 42 as value");
    assert.equal(await run("postgres"), "Live migrations applied: 6");
    assert.equal(await run("postgres"), "Live migrations applied: 0");
    assert.deepEqual((await fresh.query("select * from gold.guard")).rows, [{ value: 42 }]);
    console.log("Fresh install, repeat run and warehouse isolation passed.");

    await seedDemo(demo);
    const history = "select * from live.__drizzle_migrations order by id";
    const before = (await demo.query(history)).rows;
    // Missing lease storage must roll back both the new column and its journal entry.
    await demo.query("alter table live.collector_lease rename to missing_lease");
    await assert.rejects(run("live_migration_test"), (error: { code: number; stderr: string }) =>
      error.code === 1 && error.stderr.includes("42P01") && !error.stderr.includes(connection.password));
    assert.deepEqual((await demo.query(history)).rows, before);
    assert.equal((await demo.query(`select 1 from information_schema.columns
      where table_schema = 'live' and table_name = 'games' and column_name = 'correction_due'`)).rowCount, 0);
    await demo.query("alter table live.missing_lease rename to collector_lease");
    console.log("Failed schema check rolled back the new column and the journal entry.");

    const results = await Promise.all([run("live_migration_test"), run("live_migration_test")]);
    assert.deepEqual(results.sort(), ["Live migrations applied: 0", "Live migrations applied: 1"]);
    const after = (await demo.query(history)).rows;
    assert.equal(after.length, 6);
    assert.deepEqual(after.slice(0, 5), before);
    assert.deepEqual((await demo.query("select home_score, correction_due from live.games")).rows,
      [{ home_score: 82, correction_due: null }]);
    console.log("Concurrent 0004 upgrade applied 0005 once and preserved demo history and scores.");

    await demo.query("update live.__drizzle_migrations set hash = 'conflict' where id = 2");
    const conflict = (await demo.query(history)).rows;
    await assert.rejects(run("live_migration_test"), (error: { code: number; stderr: string }) =>
      error.code === 1 && error.stderr.includes("history mismatch") && !error.stderr.includes(connection.password));
    assert.deepEqual((await demo.query(history)).rows, conflict);
    console.log("Conflicting history refused with a nonzero exit and no credentials.");
  } finally {
    await Promise.all([fresh.end(), demo.end()]);
  }
}

void check();
