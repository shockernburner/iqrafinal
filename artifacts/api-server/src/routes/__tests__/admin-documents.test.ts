/**
 * Admin document list paging and indexing progress, against a real database.
 * Runs only when ADMIN_DOCS_PG_TEST_URL points at a throwaway database
 * (all migrations are applied to it).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

vi.mock("../../lib/auth", () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { attachUser: pass, requireAdmin: pass, requireLegalAccepted: pass };
});

const url = process.env.ADMIN_DOCS_PG_TEST_URL;
const DOCS = 13_000;

describe.skipIf(!url)("Admin documents list and indexing progress", () => {
  let server: Server;
  let base: string;
  let pool: typeof import("@workspace/db").pool;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    ({ pool } = await import("@workspace/db"));
    const { runMigrations } = await import("../../db/migrate.js");
    await runMigrations();
    await runMigrations(); // migrations must be safe to re-run on every start

    await pool.query("TRUNCATE documents CASCADE");
    const user = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ('admin-docs-test@example.com', 'Test')
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    );
    const userId = user.rows[0]!.id;
    // Newest document is "Book 13000". Job states: every 10th failed,
    // every 4th of the rest queued, 1 processing, the rest succeeded.
    await pool.query(
      `WITH docs AS (
         INSERT INTO documents (title, created_by, created_at)
         SELECT 'Book ' || i, $1, now() - make_interval(secs => $2 - i) FROM generate_series(1, $2) i
         RETURNING id, title
       ), versions AS (
         INSERT INTO document_versions
           (document_id, version, original_filename, mime_type, extension, file_size_bytes, sha256, storage_key, uploaded_by)
         SELECT id, 1, title || '.pdf', 'application/pdf', 'pdf', 1000, md5(title), 'k/' || id, $1 FROM docs
         RETURNING id, original_filename
       )
       INSERT INTO ingestion_jobs (document_version_id, status)
       SELECT id,
              CASE WHEN n % 10 = 0 THEN 'failed'
                   WHEN n = 1 THEN 'processing'
                   WHEN n % 4 = 0 THEN 'queued'
                   ELSE 'succeeded' END
         FROM (SELECT id, substring(original_filename from 'Book (\\d+)')::int AS n FROM versions) v`,
      [userId, DOCS],
    );
    // A deleted document is left out of the progress counts.
    await pool.query(`UPDATE documents SET status = 'deleted' WHERE title = 'Book 3'`);

    const express = (await import("express")).default;
    const adminRouter = (await import("../admin.js")).default;
    const app = express();
    app.use("/admin", adminRouter);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin`;
  }, 120_000);

  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  const get = async (path: string) => {
    const res = await fetch(base + path);
    return { status: res.status, body: (await res.json()) as any };
  };

  it("returns one page at a time, newest first, with the total", async () => {
    const first = await get("/documents");
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(DOCS);
    expect(first.body.page).toBe(0);
    expect(first.body.pageSize).toBe(50);
    expect(first.body.documents).toHaveLength(50);
    expect(first.body.documents[0].title).toBe("Book 13000");

    const last = await get("/documents?page=259&pageSize=50");
    expect(last.body.documents).toHaveLength(50);
    expect(last.body.documents.at(-1).title).toBe("Book 1");

    const past = await get("/documents?page=1000");
    expect(past.body.documents).toHaveLength(0);
    expect(past.body.total).toBe(DOCS);
  });

  it("searches titles on the server, treating % and _ literally", async () => {
    const hit = await get("/documents?q=" + encodeURIComponent("book 1299"));
    expect(hit.body.total).toBe(11); // 1299 and 12990–12999
    expect(hit.body.documents.map((d: any) => d.title)).toContain("Book 1299");

    expect((await get("/documents?q=" + encodeURIComponent("%"))).body.total).toBe(0);
    expect((await get("/documents?q=" + encodeURIComponent("Book_1"))).body.total).toBe(0);
  });

  it("rejects a bad page size", async () => {
    expect((await get("/documents?pageSize=500")).status).toBe(400);
    expect((await get("/documents?page=-1")).status).toBe(400);
  });

  it("counts indexing progress, leaving out deleted documents", async () => {
    const { status, body } = await get("/documents/indexing-progress");
    expect(status).toBe(200);
    // Book 3 (deleted) would have been "succeeded".
    expect(body).toEqual({ queued: 2600, processing: 1, succeeded: 9098, failed: 1300 });
  });

  it("lists a page quickly", async () => {
    const started = performance.now();
    await get("/documents?page=100");
    await get("/documents/indexing-progress");
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
