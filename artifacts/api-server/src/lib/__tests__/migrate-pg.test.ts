/**
 * The migration runner, against a real database.
 * Runs only when MIGRATE_PG_TEST_URL points at a throwaway database.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

const log = vi.hoisted(() => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("../logger.js", () => ({ logger: log }));

const url = process.env.MIGRATE_PG_TEST_URL;

describe.skipIf(!url)("runMigrations (Postgres)", () => {
  let pool: typeof import("@workspace/db").pool;
  let runMigrations: typeof import("../../db/migrate.js").runMigrations;
  const ran = () => log.info.mock.calls.filter(([, msg]) => msg === "Running migration").length;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    ({ runMigrations } = await import("../../db/migrate.js"));
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("applies every file once, even when two servers start together", async () => {
    await Promise.all([runMigrations(), runMigrations()]);
    const { rows } = await pool.query<{ file: string }>("SELECT file FROM schema_migrations ORDER BY file");
    expect(rows[0]!.file).toBe("001_auth.sql");
    expect(ran()).toBe(rows.length);
  });

  it("runs nothing on a later start", async () => {
    log.info.mockClear();
    await runMigrations();
    expect(ran()).toBe(0);
  });

  it("applies the files again on a database migrated before files were recorded", async () => {
    await pool.query("DROP TABLE schema_migrations");
    log.info.mockClear();
    await runMigrations();
    expect(ran()).toBeGreaterThan(19);
  });

  it("tries again when a table is busy, then succeeds", async () => {
    // Another connection holds a lock on users, as a live request would.
    await pool.query("DELETE FROM schema_migrations WHERE file = '007_legal_acceptance.sql'");
    const holder = await pool.connect();
    await holder.query("BEGIN; LOCK TABLE users IN ACCESS EXCLUSIVE MODE");
    await pool.query("SET lock_timeout = '1s'"); // only to keep this test short
    const migrating = runMigrations();
    setTimeout(() => void holder.query("COMMIT").finally(() => holder.release()), 12_000);
    await migrating;
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ file: "007_legal_acceptance.sql" }), expect.any(String));
  }, 30_000);
});
