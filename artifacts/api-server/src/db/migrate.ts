import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Any fixed number: while one server holds this lock, another server starting
// at the same time waits for it instead of running the same migrations.
const MIGRATION_LOCK = 7_210_420;
// A migration waits at most this long for a table that live traffic is using,
// then gives up and is tried again, instead of blocking that traffic.
const LOCK_TIMEOUT = "10s";
const ATTEMPTS = 5;

type Client = { query: (sql: string, values?: unknown[]) => Promise<unknown> };

const DEADLOCK = "40P01";
const LOCK_NOT_AVAILABLE = "55P03";

function isLockConflict(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === DEADLOCK || code === LOCK_NOT_AVAILABLE;
}

/** Runs one migration file and records it, all in one transaction. */
async function apply(client: Client, file: string, sql: string) {
  await client.query("BEGIN");
  try {
    await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (file) VALUES ($1)", [file]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/**
 * Applies the migration files not applied before, in name order. Each file runs
 * once: re-running them all on every start took locks on tables that live
 * requests were writing, and a deadlock stopped the server from starting. A
 * migration that still meets a deadlock or a busy table is tried again.
 * Add a new file for a schema change; an applied file is never run again.
 */
export async function runMigrations() {
  const migrationsDir = path.join(dirname, "migrations");
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();

  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (file text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const { rows } = await client.query<{ file: string }>("SELECT file FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.file));

    for (const file of files.filter((name) => !applied.has(name))) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      for (let attempt = 1; ; attempt++) {
        logger.info({ file, attempt }, "Running migration");
        try {
          await apply(client, file, sql);
          break;
        } catch (error) {
          if (!isLockConflict(error) || attempt === ATTEMPTS) throw error;
          logger.warn({ file, err: (error as Error).message }, "Migration met a lock conflict; trying again");
          await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
        }
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]).catch(() => undefined);
    client.release();
  }

  logger.info("Migrations complete");
}
