/**
 * Postgres Drive import store, against a real database.
 * Runs only when DRIVE_IMPORT_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { DriveImportJob, DriveImportStore } from "../drive-import-store.js";

const url = process.env.DRIVE_IMPORT_PG_TEST_URL;

describe.skipIf(!url)("Postgres Drive import store", () => {
  let store: DriveImportStore;
  let pool: typeof import("@workspace/db").pool;
  let userId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    await runMigrations(); // migrations must be safe to re-run on every start
    ({ pgDriveImportStore: store } = await import("../drive-import-pg-store.js"));
    await pool.query("DELETE FROM drive_import_jobs");
    const user = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('drive-import-test@example.com', 'Test')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    );
    userId = user.rows[0]!.id;
  });

  afterAll(async () => {
    await pool?.end();
  });

  const job = (id: string): DriveImportJob => ({
    id,
    folderUrl: "https://drive.google.com/drive/folders/abcdefghijk",
    status: "scanning",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    totalFiles: 0,
    processed: 0,
    imported: 0,
    duplicates: 0,
    skipped: 0,
    failed: 0,
    currentFile: null,
    recentResults: [],
    error: null,
  });

  it("saves progress, hands over to another server and finishes", async () => {
    const a = job("aaaaaaaa-0000-0000-0000-000000000001");
    expect(await store.createJob(a, "folder1", userId, "11111111-0000-0000-0000-00000000000a")).toBe(true);
    // Only one unfinished import at a time.
    expect(await store.createJob(job("aaaaaaaa-0000-0000-0000-000000000002"), "f", userId, "11111111-0000-0000-0000-00000000000a")).toBe(false);

    const files = Array.from({ length: 2500 }, (_, i) => ({ id: `id-${i}`, name: `file-${i}.pdf` }));
    a.status = "running";
    a.totalFiles = files.length;
    expect(await store.saveFileList(a, "11111111-0000-0000-0000-00000000000a", files)).toBe(true);

    for (let i = 0; i < 3; i++) {
      a.processed += 1;
      a.imported += 1;
      await store.markAttempt(a.id, i);
      const r = await store.recordFile(a, "11111111-0000-0000-0000-00000000000a", i, { fileName: files[i]!.name, outcome: "imported", detail: null });
      expect(r).toEqual({ owned: true, cancelRequested: false });
    }
    await store.markAttempt(a.id, 3); // in flight when the server stops

    // A live owner is not taken over.
    expect(await store.claimStale("22222222-0000-0000-0000-00000000000b", 60_000)).toBeNull();

    // Graceful shutdown hands over at once.
    await store.release("11111111-0000-0000-0000-00000000000a");
    const claimed = await store.claimStale("22222222-0000-0000-0000-00000000000b", 60_000);
    expect(claimed).not.toBeNull();
    expect(claimed!.userId).toBe(userId);
    expect(claimed!.folderId).toBe("folder1");
    expect(claimed!.job.processed).toBe(3);
    expect(claimed!.job.totalFiles).toBe(2500);
    expect(claimed!.pending).toHaveLength(2497);
    expect(claimed!.pending[0]).toEqual({ position: 3, id: "id-3", name: "file-3.pdf", attempts: 1 });

    // The old owner is fenced out.
    expect((await store.heartbeat(a.id, "11111111-0000-0000-0000-00000000000a")).owned).toBe(false);
    expect((await store.recordFile(a, "11111111-0000-0000-0000-00000000000a", 3, { fileName: "x", outcome: "failed", detail: null })).owned).toBe(false);

    // Cancel while the new owner is alive: it is asked, not forced.
    const asked = await store.requestCancel(60_000);
    expect(asked?.finishedAt).toBeNull();
    expect((await store.heartbeat(a.id, "22222222-0000-0000-0000-00000000000b")).cancelRequested).toBe(true);

    const b = claimed!.job;
    b.status = "cancelled";
    b.finishedAt = new Date().toISOString();
    await store.finishJob(b, "22222222-0000-0000-0000-00000000000b");
    const latest = await store.latestJob();
    expect(latest?.status).toBe("cancelled");
    expect(latest?.currentFile).toBeNull();

    // A new import can start once the old one is finished.
    expect(await store.createJob(job("aaaaaaaa-0000-0000-0000-000000000003"), "f", userId, "11111111-0000-0000-0000-00000000000a")).toBe(true);
  });

  it("cancels an abandoned import immediately and never resumes it", async () => {
    await pool.query("DELETE FROM drive_import_jobs");
    const c = job("aaaaaaaa-0000-0000-0000-000000000004");
    await store.createJob(c, "folder", userId, "33333333-0000-0000-0000-00000000000c");
    await pool.query(`UPDATE drive_import_jobs SET heartbeat_at = now() - interval '10 minutes'`);
    const cancelled = await store.requestCancel(120_000);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.finishedAt).not.toBeNull();
    expect(await store.claimStale("44444444-0000-0000-0000-00000000000d", 120_000)).toBeNull();
  });
});
