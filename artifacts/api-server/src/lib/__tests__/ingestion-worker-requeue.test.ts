/** A database drop while indexing puts the document back in the queue instead of failing it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { query, connect } = vi.hoisted(() => ({ query: vi.fn(), connect: vi.fn() }));
vi.mock("@workspace/db", () => ({ pool: { query, connect } }));
vi.mock("../knowledge-upload.js", () => ({ readKnowledgeObject: vi.fn(), deleteKnowledgeObject: vi.fn() }));
vi.mock("../logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { startIngestionWorker, stopIngestionWorker } = await import("../ingestion-worker.js");

let claimed = false;
let clientError: Error;

beforeEach(() => {
  vi.useFakeTimers();
  claimed = false;
  query.mockReset();
  query.mockImplementation(async (sql: string) => {
    if (/attempt_token = gen_random_uuid/.test(sql) && !claimed) {
      claimed = true;
      return { rows: [{ id: "job-1", document_version_id: "ver-1", attempt_token: "tok-1" }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  connect.mockReset();
  connect.mockResolvedValue({
    query: vi.fn(async (sql: string) => {
      if (/FROM document_versions/.test(sql)) throw clientError;
      return { rows: [], rowCount: 0 };
    }),
    release: vi.fn(),
  });
});

afterEach(async () => {
  stopIngestionWorker();
  await vi.advanceTimersByTimeAsync(10);
  vi.useRealTimers();
});

const updates = () => query.mock.calls.map(([sql]) => String(sql)).filter((sql) => /UPDATE ingestion_jobs/.test(sql));

describe("indexing worker and database errors", () => {
  it("requeues the job when the database connection drops", async () => {
    clientError = new Error("Connection terminated unexpectedly");
    startIngestionWorker();
    await vi.advanceTimersByTimeAsync(100);
    expect(updates().some((sql) => /SET status = 'queued', started_at = NULL/.test(sql))).toBe(true);
    expect(updates().some((sql) => /SET status = 'failed', error_message = \$2/.test(sql))).toBe(false);
  });

  it("still fails a job for a problem with the document itself", async () => {
    clientError = new Error("Invalid PDF structure");
    startIngestionWorker();
    await vi.advanceTimersByTimeAsync(100);
    expect(updates().some((sql) => /SET status = 'failed', error_message = \$2/.test(sql))).toBe(true);
  });
});
