/**
 * Resuming an interrupted Drive import.
 *
 * A "previous server" is simulated by writing its progress straight into the
 * in-memory store under another owner id, then letting its heartbeat go stale.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../knowledge-upload.js", () => ({
  storeKnowledgeUpload: vi.fn(),
}));

import {
  setDriveImportStore,
  resumeDriveImport,
  startDriveImport,
  getDriveImportStatus,
  cancelDriveImport,
  stopDriveImport,
  type DriveImportJob,
} from "../drive-import.js";
import { storeKnowledgeUpload } from "../knowledge-upload.js";
import { MemoryDriveImportStore } from "../drive-import-store.js";

const FOLDER_ID = "resume-folder-abc123";
const FOLDER_URL = `https://drive.google.com/drive/folders/${FOLDER_ID}`;
const DEAD_OWNER = "previous-server";
const STALE = 3 * 60_000;

function makeFiles(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `file-${String(i + 1).padStart(2, "0")}`,
    name: `doc-${String(i + 1).padStart(2, "0")}.pdf`,
  }));
}

function folderHtml(files: Array<{ id: string; name: string }>) {
  return files
    .map(
      (f) =>
        `class="flip-entry" id="entry-${f.id}" href="https://drive.google.com/file/d/${f.id}/view">` +
        `<span class="flip-entry-title">${f.name}</span>`,
    )
    .join(" ");
}

/** Stub fetch; records which files were downloaded. */
function stubDrive(files: Array<{ id: string; name: string }>, delayMs = 0) {
  const downloaded: string[] = [];
  let listings = 0;
  vi.stubGlobal("fetch", (url: string) => {
    const u = String(url);
    if (u.includes("embeddedfolderview")) {
      listings += 1;
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/html" }),
        text: () => Promise.resolve(folderHtml(files)),
      } as unknown as Response);
    }
    const id = new URL(u).searchParams.get("id") ?? "";
    downloaded.push(id);
    const response = {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/pdf", "content-length": "64" }),
      arrayBuffer: () => Promise.resolve(new Uint8Array(64).buffer),
    } as unknown as Response;
    return delayMs ? new Promise((r) => setTimeout(() => r(response), delayMs)) : Promise.resolve(response);
  });
  return { downloaded, listings: () => listings };
}

function newJob(overrides: Partial<DriveImportJob> = {}): DriveImportJob {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    folderUrl: FOLDER_URL,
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
    ...overrides,
  };
}

/** Write a previous server's progress: `done` files finished out of `files`. */
async function seedInterrupted(files: Array<{ id: string; name: string }>, done: number) {
  const job = newJob();
  await store.createJob(job, FOLDER_ID, "user-1", DEAD_OWNER);
  job.status = "running";
  job.totalFiles = files.length;
  await store.saveFileList(job, DEAD_OWNER, files);
  for (let i = 0; i < done; i++) {
    job.processed += 1;
    job.imported += 1;
    job.recentResults = [{ fileName: files[i]!.name, outcome: "imported" as const, detail: null }, ...job.recentResults];
    await store.markAttempt(job.id, i);
    await store.recordFile(job, DEAD_OWNER, i, job.recentResults[0]!);
  }
  return job;
}

async function waitForTerminal(): Promise<DriveImportJob> {
  for (let i = 0; i < 150; i++) {
    await vi.advanceTimersByTimeAsync(200);
    const job = await getDriveImportStatus();
    if (job?.finishedAt) return job;
  }
  throw new Error("Import did not finish");
}

let store: MemoryDriveImportStore;

beforeEach(() => {
  vi.useFakeTimers();
  store = new MemoryDriveImportStore();
  setDriveImportStore(store);
  vi.mocked(storeKnowledgeUpload).mockReset();
  vi.mocked(storeKnowledgeUpload).mockResolvedValue({
    documentId: "doc-id",
    versionId: "ver-id",
    jobId: "job-id",
    sha256: "abc",
    ingestionStatus: "queued",
  } as const);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Resuming an interrupted Drive import", () => {
  it("continues from where the stopped server left off, keeping earlier counts", async () => {
    const files = makeFiles(10);
    const drive = stubDrive(files);
    const seeded = await seedInterrupted(files, 4);

    // While the previous server is still alive, nothing is taken over.
    expect(await resumeDriveImport()).toBe(false);

    await vi.advanceTimersByTimeAsync(STALE);
    expect(await resumeDriveImport()).toBe(true);
    const finished = await waitForTerminal();

    expect(finished.id).toBe(seeded.id);
    expect(finished.status).toBe("succeeded");
    expect(finished.totalFiles).toBe(10);
    expect(finished.processed).toBe(10);
    expect(finished.imported).toBe(10);
    // The folder was not rescanned and only the 6 unfinished files were downloaded.
    expect(drive.listings()).toBe(0);
    expect(drive.downloaded).toEqual(files.slice(4).map((f) => f.id));
    expect(store.jobs[0]!.files.every((f) => f.outcome === "imported")).toBe(true);
  });

  it("rescans the folder when the server stopped during the scan", async () => {
    const files = makeFiles(5);
    const drive = stubDrive(files);
    await store.createJob(newJob(), FOLDER_ID, "user-1", DEAD_OWNER);

    await vi.advanceTimersByTimeAsync(STALE);
    expect(await resumeDriveImport()).toBe(true);
    const finished = await waitForTerminal();

    expect(drive.listings()).toBe(1);
    expect(finished.status).toBe("succeeded");
    expect(finished.imported).toBe(5);
  });

  it("gives up on a file that was in progress during repeated interruptions", async () => {
    const files = makeFiles(3);
    const drive = stubDrive(files);
    await seedInterrupted(files, 0);
    for (let i = 0; i < 3; i++) await store.markAttempt(store.jobs[0]!.job.id, 1);

    await vi.advanceTimersByTimeAsync(STALE);
    await resumeDriveImport();
    const finished = await waitForTerminal();

    expect(finished.status).toBe("succeeded");
    expect(finished.imported).toBe(2);
    expect(finished.failed).toBe(1);
    expect(drive.downloaded).not.toContain("file-02");
    expect(finished.recentResults.find((r) => r.fileName === "doc-02.pdf")?.detail).toMatch(/interrupted 3 times/);
  });

  it("refuses a new import while an interrupted one is waiting to resume", async () => {
    const files = makeFiles(3);
    stubDrive(files);
    const seeded = await seedInterrupted(files, 1);

    const result = await startDriveImport(FOLDER_URL, "user-1");
    expect(result.started).toBe(false);
    expect(result.job?.id).toBe(seeded.id);
  });

  it("cancels an interrupted import at once, and does not resume it", async () => {
    const files = makeFiles(3);
    const drive = stubDrive(files);
    await seedInterrupted(files, 1);
    await vi.advanceTimersByTimeAsync(STALE);

    expect(await cancelDriveImport()).toBe(true);
    const job = await getDriveImportStatus();
    expect(job?.status).toBe("cancelled");
    expect(job?.finishedAt).not.toBeNull();

    expect(await resumeDriveImport()).toBe(false);
    expect(drive.downloaded).toEqual([]);
    // A new import can start now.
    expect((await startDriveImport(FOLDER_URL, "user-1")).started).toBe(true);
    await waitForTerminal();
  });

  it("on shutdown, leaves unfinished files for the next server and hands the import over at once", async () => {
    const files = makeFiles(12);
    stubDrive(files, 50);
    const { started } = await startDriveImport(FOLDER_URL, "user-1");
    expect(started).toBe(true);

    await vi.advanceTimersByTimeAsync(120);
    await stopDriveImport();
    await vi.advanceTimersByTimeAsync(1_000);

    const saved = store.jobs[0]!;
    expect(saved.job.finishedAt).toBeNull();
    expect(saved.heartbeatAt).toBe(0);
    const done = saved.files.filter((f) => f.outcome !== null).length;
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(12);
    expect(saved.job.processed).toBe(done);
  });
});

describe("A database drop during an import", () => {
  it("pauses the import instead of failing it, and resumes it by itself when the database is back", async () => {
    const { startDriveImportResumer } = await import("../drive-import.js");
    const files = makeFiles(5);
    const drive = stubDrive(files);
    vi.mocked(storeKnowledgeUpload)
      .mockResolvedValueOnce({ documentId: "d", versionId: "v", jobId: "j", sha256: "1", ingestionStatus: "queued" } as const)
      .mockResolvedValueOnce({ documentId: "d", versionId: "v", jobId: "j", sha256: "2", ingestionStatus: "queued" } as const)
      .mockRejectedValueOnce(new Error("Connection terminated unexpectedly"));
    startDriveImportResumer();

    await startDriveImport(FOLDER_URL, "user-1");
    await vi.advanceTimersByTimeAsync(1_000);
    const paused = await store.latestJob();
    expect(paused?.status).toBe("running");
    expect(paused?.finishedAt).toBeNull();
    expect(paused?.failed).toBe(0);

    // The resumer looks again within a minute and continues from file 3.
    await vi.advanceTimersByTimeAsync(61_000);
    const done = await waitForTerminal();
    expect(done.status).toBe("succeeded");
    expect(done.imported).toBe(5);
    expect(done.failed).toBe(0);
    expect(drive.downloaded.filter((id) => id === "file-01")).toHaveLength(1);
    expect(drive.downloaded).toContain("file-03");
  });
});

describe("Retrying a finished import", () => {
  /** A previous server's import that failed with file 3 failed and file 4 never reached. */
  async function seedFailed(files: Array<{ id: string; name: string }>) {
    const job = await seedInterrupted(files, 2);
    job.processed += 1;
    job.failed += 1;
    const failed = { fileName: files[2]!.name, outcome: "failed" as const, detail: "Download failed (HTTP 500)." };
    job.recentResults = [failed, ...job.recentResults];
    await store.recordFile(job, DEAD_OWNER, 2, failed);
    job.status = "failed";
    job.error = "Connection terminated unexpectedly";
    job.finishedAt = new Date().toISOString();
    await store.finishJob(job, DEAD_OWNER);
  }

  it("downloads only the failed and unreached files, then finishes with corrected counts", async () => {
    const { retryDriveImport } = await import("../drive-import.js");
    const files = makeFiles(4);
    const drive = stubDrive(files);
    await seedFailed(files);

    const result = await retryDriveImport();
    expect(result.started).toBe(true);
    const done = await waitForTerminal();
    expect(drive.downloaded).toEqual(["file-03", "file-04"]);
    expect(drive.listings()).toBe(0);
    expect(done).toMatchObject({ status: "succeeded", processed: 4, imported: 4, failed: 0, error: null });
  });

  it("has nothing to retry after an import that finished without failures", async () => {
    const { retryDriveImport } = await import("../drive-import.js");
    const files = makeFiles(2);
    stubDrive(files);
    const job = await seedInterrupted(files, 2);
    job.status = "succeeded";
    job.finishedAt = new Date().toISOString();
    await store.finishJob(job, DEAD_OWNER);

    expect((await retryDriveImport()).started).toBe(false);
  });
});
