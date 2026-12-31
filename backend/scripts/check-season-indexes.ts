// Local, standalone PERF-13 check. Run from backend with DB_TARGET=local and tsx.
import assert from "node:assert/strict";
import type { QueryConfig } from "pg";
import { ENV } from "../src/config/env";
import { pool } from "../src/db/client";
import { getPlayerRoundRatings, getPlayerRoundStats, getPlayerRoundWinShares, getPlayerStatsScopes } from "../src/db/season-advanced";
import { getPlayerForm } from "../src/db/season-form";
import { getGames, getPlayerGameLog, getPlayerShots } from "../src/db/season-games";
import { getPlayerRegistrations, getTeamRoster } from "../src/db/season-identities";
import { getSeasonStats } from "../src/db/season-stats";

const tables = [
  "app_shots", "app_game_player_stats", "app_registrations", "app_games",
  "app_season_player_stats_traditional", "app_season_player_stats_advanced",
  "app_season_player_stats_scoring", "app_season_player_stats_misc",
  "app_player_round_stats", "app_player_round_ratings", "app_player_round_win_shares",
];

async function main() {
  const url = new URL(ENV.DB_URL);
  assert(ENV.DB_TARGET === "local" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    && !url.searchParams.has("host") && !url.searchParams.has("hostaddr"), "Requires local PostgreSQL");
  const client = await pool.connect();
  const original = pool.query;
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    const schema = (await client.query("SELECT current_schema() AS name")).rows[0].name;
    assert.equal(schema, ENV.DB_SCHEMA);
    const inventory = await client.query(
      "SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = ANY($2) ORDER BY tablename, indexname",
      [schema, tables],
    );
    for (const row of inventory.rows) console.log(row.indexdef);
    assert.equal(new Set(inventory.rows.map((row) => row.tablename)).size, tables.length);

    // Run Drizzle's actual queries on this one read-only connection. Keep its row mode and
    // bound values, including any separate count query, without duplicating the SQL here.
    const queries: QueryConfig[] = [];
    pool.query = ((input: QueryConfig | string, values?: unknown[]) => {
      const query = typeof input === "string" ? { text: input, values } : { ...input, values: values ?? input.values };
      if (tables.some((table) => query.text.includes(table))) queries.push(query);
      return client.query(query);
    }) as typeof pool.query;

    async function check(label: string, read: () => Promise<unknown>) {
      queries.length = 0;
      await read();
      assert(queries.length > 0, `No SQL captured for ${label}`);
      for (const { text, values } of queries) {
        const name = /^\s*select count\(/i.test(text) ? label + " count" : label;
        const explain = "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) " + text;
        const runs = [];
        for (let i = 0; i < 10; i++) {
          const result = await client.query(explain, values);
          if (i > 0) runs.push(result.rows[0]["QUERY PLAN"][0]);
        }
        const median = runs.sort((a, b) => a["Execution Time"] - b["Execution Time"])[4];
        const plan = median.Plan;
        assert(plan["Actual Rows"] > 0, `No rows for ${name}. Check local fixtures before comparing plans.`);
        console.log(name, plan["Actual Rows"], median["Execution Time"], plan["Shared Hit Blocks"] + plan["Shared Read Blocks"]);
        if (process.argv.includes("--plans")) console.log(JSON.stringify(plan, null, 2));
      }
    }

    console.log("Read / rows / median ms / shared block accesses");
    for (const [year, person, club] of [["E2025", "003527", "DUB"], ["E2024", "012640", "PRS"]]) {
      await check(year + " shots", () => getPlayerShots(year, person, "RS"));
      await check(year + " game log", () => getPlayerGameLog(year, person, 100, 0));
      await check(year + " registration", () => getPlayerRegistrations(year, person));
      await check(year + " roster", () => getTeamRoster(year, club, 50, 0));
      await check(year + " player", () => getSeasonStats(year, "RS", "perGame", 50, 0, person));
      await check(year + " league", () => getSeasonStats(year, "RS", "perGame", 50, 0));
      await check(year + " stats", () => getPlayerRoundStats(year, "RS", person));
      await check(year + " ratings", () => getPlayerRoundRatings(year, "RS", person));
      await check(year + " shares", () => getPlayerRoundWinShares(year, "RS", person));
      await check(year + " scopes", () => getPlayerStatsScopes(year, person));
      await check(year + " round", () => getGames(year, 10, 0, "played", "asc", "RS", 10));
      await check(year + " latest", () => getGames(year, 10, 0, "played", "desc"));
      await check(year + " form", () => getPlayerForm(year, "RS", 5));
    }
    await check("E2025 veteran shots", () => getPlayerShots("E2025", "005985", "RS"));
  } finally {
    pool.query = original;
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
}

main().finally(() => pool.end()).catch((error) => {
  console.error(error instanceof assert.AssertionError ? error.message : "Could not check local season query plans");
  process.exitCode = 1;
});
