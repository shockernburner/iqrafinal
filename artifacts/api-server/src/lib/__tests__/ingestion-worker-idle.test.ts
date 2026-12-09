/**
 * The database is billed while it is in use and for 5 minutes after the last
 * query, so an idle indexing worker must leave it alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { query, connect } = vi.hoisted(() => ({ query: vi.fn(), connect: vi.fn() }));
vi.mock("@workspace/db", () => ({ pool: { query, connect } }));
vi.mock("../knowledge-upload.js", () => ({ readKnowledgeObject: vi.fn(), deleteKnowledgeObject: vi.fn() }));

const { startIngestionWorker, stopIngestionWorker } = await import("../ingestion-worker.js");
const { wakeIngestionWorker } = await import("../ingestion-signal.js");

const MINUTE = 60_000;
const claims = () => query.mock.calls.filter(([sql]) => /attempt_token = gen_random_uuid/.test(sql)).length;
let processingElsewhere = false;

beforeEach(() => {
  vi.useFakeTimers();
  processingElsewhere = false;
  query.mockReset();
  query.mockImplementation(async (sql: string) =>
    /^\s*SELECT 1 FROM ingestion_jobs/.test(sql) && processingElsewhere ? { rows: [{}], rowCount: 1 } : { rows: [], rowCount: 0 },
  );
});

afterEach(async () => {
  stopIngestionWorker();
  await vi.advanceTimersByTimeAsync(10);
  vi.useRealTimers();
});

describe("idle indexing worker", () => {
  it("stops querying the database when there is nothing to index", async () => {
    startIngestionWorker();
    await vi.advanceTimersByTimeAsync(MINUTE);
    const afterStart = query.mock.calls.length;
    expect(claims()).toBe(1); // it did look once, on start
    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    expect(query.mock.calls.length).toBe(afterStart);
  });

  it("looks again at once when a document is uploaded", async () => {
    startIngestionWorker();
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    wakeIngestionWorker();
    await vi.advanceTimersByTimeAsync(10);
    expect(claims()).toBe(2);
  });

  it("keeps checking each minute while a job is in progress, so an interrupted one is picked up", async () => {
    processingElsewhere = true;
    startIngestionWorker();
    await vi.advanceTimersByTimeAsync(10 * MINUTE + 10);
    expect(claims()).toBe(11);
  });
});
