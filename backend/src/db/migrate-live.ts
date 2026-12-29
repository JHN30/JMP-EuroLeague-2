import { createHash } from "node:crypto";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { readMigrationFiles, type MigrationMeta } from "drizzle-orm/migrator";
import { db, pool } from "./client";

type Applied = { created_at: string; hash: string };

function matches(entry: Applied, migration: MigrationMeta | undefined) {
  if (!migration || Number(entry.created_at) !== migration.folderMillis) return false;
  if (entry.hash === migration.hash) return true;
  // Drizzle hashes the file bytes. The demo may have run from a Windows or Linux checkout.
  const source = migration.sql.join("--> statement-breakpoint");
  const alternate = source.includes("\r\n") ? source.replaceAll("\r\n", "\n") : source.replaceAll("\n", "\r\n");
  return entry.hash === createHash("sha256").update(alternate).digest("hex");
}

async function migrateLive() {
  const migrations = readMigrationFiles({ migrationsFolder: join(__dirname, "../../drizzle/live") });
  return db.transaction(async tx => {
    // Keep the lock, history check and DDL in one transaction, including on pooled Neon connections.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('live.__drizzle_migrations'))`);
    await tx.execute(sql`create schema if not exists live`);
    await tx.execute(sql`create table if not exists live.__drizzle_migrations (
      id serial primary key, hash text not null, created_at bigint
    )`);
    const { rows } = await tx.execute<Applied>(sql`
      select created_at, hash from live.__drizzle_migrations order by created_at, id
    `);
    if (rows.some((entry, i) => !matches(entry, migrations[i]))) {
      throw new Error("Live migration history mismatch");
    }

    const pending = migrations.slice(rows.length);
    for (const migration of pending) {
      for (const statement of migration.sql) await tx.execute(sql.raw(statement));
      await tx.execute(sql`
        insert into live.__drizzle_migrations (hash, created_at)
        values (${migration.hash}, ${migration.folderMillis})
      `);
    }
    // A copied journal alone cannot prove that the collector can use the expected schema.
    await tx.execute(sql`select correction_due from live.games limit 0`);
    await tx.execute(sql`select id, holder, acquired_at, expires_at from live.collector_lease limit 0`);
    return pending.length;
  });
}

void migrateLive()
  .then(count => console.log(`Live migrations applied: ${count}`))
  .catch((error: unknown) => {
    // Driver errors may contain credentials or SQL. Report only a known reason or SQLSTATE.
    const code = error instanceof Error && error.cause instanceof Error && "code" in error.cause
      ? error.cause.code : undefined;
    const reason = error instanceof Error && error.message === "Live migration history mismatch"
      ? error.message
      : typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? `SQLSTATE ${code}` : "Check database access and migration files";
    console.error(`Live migration failed. ${reason}.`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
