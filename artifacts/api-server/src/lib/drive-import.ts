import { randomUUID } from "node:crypto";
import { isTransientDbError } from "./db-errors";
import { storeKnowledgeUpload } from "./knowledge-upload";
import { logger } from "./logger";
import type { DriveImportFile, DriveImportJob, DriveImportResult, DriveImportStore } from "./drive-import-store";

export type { DriveImportJob, DriveImportResult } from "./drive-import-store";

/**
 * Google Drive folder import.
 *
 * Works with publicly shared ("anyone with the link") folders: the folder tree is
 * read via Drive's public embedded folder view and files are downloaded one at a
 * time via the public download endpoint. Each file goes through the standard
 * knowledge upload pipeline (validation, sha256 dedupe, ingestion job), so
 * indexing and post-index original deletion behave exactly like manual uploads.
 *
 * Downloads run with bounded concurrency (DOWNLOAD_CONCURRENCY) to cut wall-clock
 * time on large folders. The store/dedupe step remains sequential: each completed
 * download is stored before the next store begins, keeping deduplication orderly.
 * Google rate-limit responses (HTTP 429 / 503) trigger exponential backoff + retry.
 *
 * Only one import can run at a time.
 *
 * Progress is saved in the database after every file. If the server stops
 * (Autoscale scale-down, redeploy, crash), the import's heartbeat goes stale and
 * the next server to start (or any running one) resumes it from the first file
 * without an outcome. Files already stored are deduplicated by sha256, so a file
 * that was mid-flight at the interruption is at worst reported as a duplicate.
 * A dropped database connection is handled the same way: the import pauses and
 * resumes once the database answers again, instead of failing.
 */

const SUPPORTED_EXTENSIONS = new Set(["pdf", "docx", "txt", "html"]);
const MAX_FILE_BYTES = Number(process.env.MAX_KNOWLEDGE_UPLOAD_BYTES ?? 50 * 1024 * 1024);
const MAX_FOLDER_DEPTH = 6;
const MAX_TOTAL_FILES = 100_000;
const RECENT_RESULTS_CAP = 50;

/** Number of files downloaded concurrently. Keep modest to respect Drive rate limits. */
const DOWNLOAD_CONCURRENCY = 4;

/** Maximum retries on transient rate-limit responses (429 / 503). */
const MAX_RATE_LIMIT_RETRIES = 5;

/** Base delay for exponential backoff (ms). Doubles each retry, capped at 60 s. */
const BACKOFF_BASE_MS = 2_000;

type DriveEntry = { id: string; name: string; isFolder: boolean };

/** How often a running import shows it is alive. */
const HEARTBEAT_MS = 30_000;
/** An import whose server has been silent this long is taken over (resumed). */
const STALE_AFTER_MS = 2 * 60_000;
/** How often each server looks for an interrupted import to resume. */
const RESUME_CHECK_MS = 60_000;
/**
 * A file that was mid-download during this many interruptions is marked failed
 * rather than retried again: it may be what is crashing the server.
 */
const MAX_FILE_ATTEMPTS = 3;

/** Identifies this server process as the owner of the import it runs. */
const instanceId = randomUUID();

const state: {
  job: DriveImportJob | null;
  cancelRequested: boolean;
  ownershipLost: boolean;
  stopping: boolean;
} = {
  job: null,
  cancelRequested: false,
  ownershipLost: false,
  stopping: false,
};

let storeOverride: DriveImportStore | null = null;
let defaultStore: Promise<DriveImportStore> | null = null;

/** For tests: use an in-memory store instead of Postgres. */
export function setDriveImportStore(store: DriveImportStore | null) {
  storeOverride = store;
  state.job = null;
  state.cancelRequested = false;
  state.ownershipLost = false;
  state.stopping = false;
}

function getStore(): Promise<DriveImportStore> {
  if (storeOverride) return Promise.resolve(storeOverride);
  // Loaded lazily so importing this module never needs a database.
  defaultStore ??= import("./drive-import-pg-store").then((m) => m.pgDriveImportStore);
  return defaultStore;
}

/** True when the loop should stop taking new files. */
function shouldStop() {
  return state.cancelRequested || state.ownershipLost || state.stopping;
}

export function parseDriveFolderUrl(url: string): string | null {
  const m =
    url.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/) ||
    url.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1]! : null;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

async function listPublicFolder(folderId: string): Promise<DriveEntry[]> {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${folderId}#list`);
  if (!res.ok) {
    throw new Error(`Drive folder listing failed (HTTP ${res.status}). Is the folder shared as "anyone with the link"?`);
  }
  const html = await res.text();
  const blocks = html.split('class="flip-entry"').slice(1);
  const entries: DriveEntry[] = [];
  for (const block of blocks) {
    const id = block.match(/id="entry-([\w-]+)"/)?.[1];
    const href = block.match(/href="([^"]+)"/)?.[1] ?? "";
    const name = block.match(/flip-entry-title">([^<]+)</)?.[1];
    if (!id || !name) continue;
    entries.push({ id, name: decodeHtmlEntities(name), isFolder: href.includes("/drive/folders/") });
  }
  return entries;
}

/** Recursively collect all files under a folder (depth-first, stable order). */
async function collectFiles(
  folderId: string,
  depth: number,
  out: Array<{ id: string; name: string }>,
  limits: { truncated: boolean },
): Promise<void> {
  if (shouldStop()) return;
  if (depth > MAX_FOLDER_DEPTH || out.length >= MAX_TOTAL_FILES) {
    limits.truncated = true;
    return;
  }
  const entries = await listPublicFolder(folderId);
  for (const entry of entries) {
    if (shouldStop()) return;
    if (out.length >= MAX_TOTAL_FILES) {
      limits.truncated = true;
      return;
    }
    if (entry.isFolder) {
      await collectFiles(entry.id, depth + 1, out, limits);
    } else {
      out.push({ id: entry.id, name: entry.name });
    }
  }
}

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  html: "text/html",
};

/** Hosts the virus-scan confirm form is allowed to point at. Anything else is rejected (SSRF guard). */
const ALLOWED_DOWNLOAD_HOSTS = new Set(["drive.google.com", "drive.usercontent.google.com", "docs.google.com"]);

/** Sleep for `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Clamp a value between min and max. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Download a publicly shared Drive file, retrying on rate-limit responses
 * (HTTP 429 / 503) with exponential backoff.
 *
 * Throws on unrecoverable errors (403 permission/quota, 404, content mismatch).
 */
async function downloadPublicFile(fileId: string, extension: string): Promise<Buffer> {
  let attempt = 0;

  while (true) {
    let res = await fetch(`https://drive.google.com/uc?export=download&id=${fileId}`, { redirect: "follow" });

    // Exponential backoff for transient rate-limit responses.
    if (res.status === 429 || res.status === 503) {
      if (attempt >= MAX_RATE_LIMIT_RETRIES) {
        throw new Error(`Download failed after ${attempt} retries (HTTP ${res.status} rate limit).`);
      }
      // Honour Retry-After header when present, otherwise use exponential backoff.
      const retryAfter = res.headers.get("retry-after");
      const backoffMs = retryAfter
        ? clamp(Number(retryAfter) * 1000, BACKOFF_BASE_MS, 60_000)
        : clamp(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_BASE_MS, 60_000);
      attempt++;
      await sleep(backoffMs);
      continue;
    }

    let contentType = res.headers.get("content-type") ?? "";
    if (res.ok && contentType.includes("text/html")) {
      const page = await res.text();
      // Drive serves a virus-scan interstitial for larger files. Detect it explicitly:
      // it contains a download form whose action targets a Google download host.
      const action = page.match(/<form[^>]+action="([^"]+)"/)?.[1];
      let confirmUrl: URL | null = null;
      if (action) {
        try {
          confirmUrl = new URL(action, "https://drive.google.com");
        } catch {
          confirmUrl = null;
        }
      }
      if (!confirmUrl || confirmUrl.protocol !== "https:" || !ALLOWED_DOWNLOAD_HOSTS.has(confirmUrl.hostname)) {
        if (extension === "html") {
          // The file itself is an HTML document — treat the body as content.
          return Buffer.from(page, "utf-8");
        }
        throw new Error("Drive returned an HTML page instead of the file (not public or quota exceeded).");
      }
      for (const m of page.matchAll(/name="([^"]+)" value="([^"]*)"/g)) {
        confirmUrl.searchParams.set(m[1]!, m[2]!);
      }
      res = await fetch(confirmUrl.toString(), { redirect: "follow" });
      contentType = res.headers.get("content-type") ?? "";

      // Rate-limit on confirm step as well.
      if (res.status === 429 || res.status === 503) {
        if (attempt >= MAX_RATE_LIMIT_RETRIES) {
          throw new Error(`Download (confirm) failed after ${attempt} retries (HTTP ${res.status} rate limit).`);
        }
        const backoffMs = clamp(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_BASE_MS, 60_000);
        attempt++;
        await sleep(backoffMs);
        continue;
      }

      if (contentType.includes("text/html") && extension !== "html") {
        throw new Error("Drive did not serve the file content (download quota may be exceeded).");
      }
    }

    if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_FILE_BYTES) throw new Error("File exceeds the per-file size limit.");
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength > MAX_FILE_BYTES) throw new Error("File exceeds the per-file size limit.");
    return buffer;
  }
}


function recordResult(job: DriveImportJob, result: DriveImportResult) {
  job.processed += 1;
  if (result.outcome === "imported") job.imported += 1;
  else if (result.outcome === "duplicate") job.duplicates += 1;
  else if (result.outcome === "skipped") job.skipped += 1;
  else job.failed += 1;
  job.recentResults = [result, ...job.recentResults].slice(0, RECENT_RESULTS_CAP);
}

/**
 * Download one file and return the result ready for storing, or a skipped/failed
 * result if the file should not be stored at all.
 */
type DownloadReady =
  | { kind: "store"; file: DriveImportFile; extension: string; buffer: Buffer }
  | { kind: "done"; file: DriveImportFile; result: DriveImportResult };

async function downloadOne(file: DriveImportFile): Promise<DownloadReady> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    return { kind: "done", file, result: { fileName: file.name, outcome: "skipped", detail: "Unsupported file type." } };
  }
  try {
    const buffer = await downloadPublicFile(file.id, extension);
    return { kind: "store", file, extension, buffer };
  } catch (error) {
    return {
      kind: "done",
      file,
      result: {
        fileName: file.name,
        outcome: "failed",
        detail: error instanceof Error ? error.message : "Unexpected error.",
      },
    };
  }
}

/** Store a downloaded file through the normal upload pipeline (validation, dedupe, ingestion job). */
async function storeOne(ready: Extract<DownloadReady, { kind: "store" }>, userId: string): Promise<DriveImportResult> {
  try {
    const uploadResult = await storeKnowledgeUpload(
      {
        originalname: ready.file.name,
        mimetype: MIME_BY_EXTENSION[ready.extension] ?? "application/octet-stream",
        size: ready.buffer.byteLength,
        buffer: ready.buffer,
      } as Express.Multer.File,
      userId,
    );
    if ("error" in uploadResult) {
      return {
        fileName: ready.file.name,
        outcome: uploadResult.status === 409 ? "duplicate" : "failed",
        detail: uploadResult.error ?? null,
      };
    }
    return { fileName: ready.file.name, outcome: "imported", detail: null };
  } catch (error) {
    // The database dropped: pause the import (the file is redone on resume) rather than fail the file.
    if (isTransientDbError(error)) throw error;
    return {
      fileName: ready.file.name,
      outcome: "failed",
      detail: error instanceof Error ? error.message : "Unexpected error.",
    };
  }
}

/**
 * Runs an import, new or resumed. `pending` is null when the folder still has to
 * be scanned; otherwise it is the files left to do, in order.
 */
async function executeImport(
  store: DriveImportStore,
  job: DriveImportJob,
  folderId: string,
  userId: string,
  pending: DriveImportFile[] | null,
) {
  /** Count a file's outcome and save it; notices a cancel request or lost ownership. */
  const record = async (file: DriveImportFile, result: DriveImportResult) => {
    if (state.stopping) return; // left without an outcome; the resumed import redoes it
    recordResult(job, result);
    const check = await store.recordFile(job, instanceId, file.position, result);
    if (!check.owned) state.ownershipLost = true;
    if (check.cancelRequested) state.cancelRequested = true;
  };

  let paused = false;
  try {
    let files = pending;
    if (files === null) {
      const found: Array<{ id: string; name: string }> = [];
      const limits = { truncated: false };
      await collectFiles(folderId, 0, found, limits);
      if (shouldStop()) return;
      if (found.length === 0) {
        throw new Error("No files found. Check that the folder is shared as \"anyone with the link\".");
      }
      job.totalFiles = found.length;
      job.status = "running";
      if (limits.truncated) {
        job.error = `Folder scan hit a limit (max ${MAX_TOTAL_FILES} files, ${MAX_FOLDER_DEPTH} levels deep); importing the ${found.length} files found. Run the import again for the rest.`;
      }
      if (!(await store.saveFileList(job, instanceId, found))) {
        state.ownershipLost = true;
        return;
      }
      files = found.map((f, position) => ({ position, id: f.id, name: f.name, attempts: 0 }));
    }

    // Files that were mid-download during repeated interruptions are given up on.
    const todo: DriveImportFile[] = [];
    for (const file of files) {
      if (file.attempts >= MAX_FILE_ATTEMPTS) {
        await record(file, {
          fileName: file.name,
          outcome: "failed",
          detail: `The import was interrupted ${file.attempts} times while this file was in progress, so it was skipped. Run the import again to retry it.`,
        });
      } else {
        todo.push(file);
      }
    }

    /**
     * Concurrent download pipeline.
     *
     * A sliding window of up to DOWNLOAD_CONCURRENCY in-flight downloads. As the
     * window fills we drain from the front, storing each completed download
     * before the next, so the store step stays sequential (deduplication remains
     * orderly) while downloads overlap.
     */
    const inFlight: Promise<DownloadReady>[] = [];

    for (let i = 0; i < todo.length; i++) {
      if (shouldStop()) break;

      const file = todo[i]!;
      job.currentFile = file.name;
      await store.markAttempt(job.id, file.position);
      inFlight.push(downloadOne(file));

      if (inFlight.length >= DOWNLOAD_CONCURRENCY || i === todo.length - 1) {
        const ready = await inFlight.shift()!;
        if (shouldStop()) break;
        await record(ready.file, ready.kind === "done" ? ready.result : await storeOne(ready, userId));
      }
    }

    // Downloads still in flight. If the server is stopping or another server took
    // over, leave them without an outcome so the resumed import redoes them.
    // After a cancel, record the ones that ended on their own but store nothing new.
    for (const p of inFlight) {
      const ready = await p;
      if (state.stopping || state.ownershipLost) continue;
      if (ready.kind === "done") {
        await record(ready.file, ready.result);
      } else if (!state.cancelRequested) {
        await record(ready.file, await storeOne(ready, userId));
      }
    }

    if (state.stopping || state.ownershipLost) return;
    job.status = state.cancelRequested ? "cancelled" : "succeeded";
  } catch (error) {
    if (state.stopping || state.ownershipLost) return;
    if (isTransientDbError(error)) {
      // Leave the job unfinished and hand it over; the resumer (this server or
      // another) picks it up once the database answers again.
      paused = true;
      state.ownershipLost = true;
      logger.warn({ jobId: job.id, err: error }, "Drive import paused by a database connection error; it will resume when the database is back");
      return;
    }
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Import failed.";
  } finally {
    if (paused) {
      await store.release(instanceId).catch(() => undefined); // if the database is still down, the heartbeat goes stale instead
      watchForInterruptedImport();
    } else if (state.stopping || state.ownershipLost) {
      logger.info({ jobId: job.id }, "Drive import paused here; it will resume on another server start");
    } else {
      if (state.cancelRequested && job.status !== "failed") job.status = "cancelled";
      job.currentFile = null;
      job.finishedAt = new Date().toISOString();
      await store.finishJob(job, instanceId).catch((err) => {
        logger.error({ err, jobId: job.id }, "Could not save the finished Drive import");
      });
    }
  }
}

/** Runs an import in the background with a heartbeat, so other servers know it is alive. */
function runImport(
  store: DriveImportStore,
  job: DriveImportJob,
  folderId: string,
  userId: string,
  pending: DriveImportFile[] | null,
) {
  state.job = job;
  state.cancelRequested = false;
  state.ownershipLost = false;
  const beat = setInterval(() => {
    if (state.stopping) return; // keep the released job stale so the next server resumes it at once
    store
      .heartbeat(job.id, instanceId)
      .then((check) => {
        if (!check.owned && !job.finishedAt) state.ownershipLost = true;
        if (check.cancelRequested) state.cancelRequested = true;
      })
      .catch((err) => logger.warn({ err }, "Drive import heartbeat failed"));
  }, HEARTBEAT_MS);
  beat.unref?.();
  void executeImport(store, job, folderId, userId, pending)
    .catch((err) => logger.error({ err, jobId: job.id }, "Drive import stopped unexpectedly"))
    .finally(() => clearInterval(beat));
}

function isRunningHere() {
  return Boolean(state.job && !state.job.finishedAt && !state.ownershipLost);
}

/** The import shown in the admin panel: the one running here, else the latest saved one. */
export async function getDriveImportStatus(): Promise<DriveImportJob | null> {
  const store = await getStore();
  const latest = await store.latestJob();
  // Running on another server, or interrupted: watch it in case it needs resuming.
  if (latest && !latest.finishedAt && !isRunningHere()) watchForInterruptedImport();
  if (state.job && (!latest || latest.id === state.job.id)) return state.job;
  return latest;
}

export async function cancelDriveImport(): Promise<boolean> {
  const store = await getStore();
  if (isRunningHere()) state.cancelRequested = true;
  const job = await store.requestCancel(STALE_AFTER_MS);
  return Boolean(job) || isRunningHere();
}

export async function startDriveImport(folderUrl: string, userId: string) {
  if (isRunningHere()) {
    return { started: false as const, job: state.job };
  }
  const folderId = parseDriveFolderUrl(folderUrl);
  if (!folderId) {
    return { started: false as const, invalidUrl: true as const, job: null };
  }
  const job: DriveImportJob = {
    id: randomUUID(),
    folderUrl,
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
  };
  const store = await getStore();
  if (!(await store.createJob(job, folderId, userId, instanceId))) {
    // Another import is unfinished (possibly on another server, or waiting to resume).
    return { started: false as const, job: await store.latestJob() };
  }
  runImport(store, job, folderId, userId, null);
  return { started: true as const, job };
}

/** Resumes an interrupted import if there is one and this server is free. */
export async function resumeDriveImport(): Promise<boolean> {
  if (isRunningHere() || state.stopping) return false;
  const store = await getStore();
  const claimed = await store.claimStale(instanceId, STALE_AFTER_MS);
  if (!claimed) return false;
  const scanFinished = claimed.job.status !== "scanning";
  logger.info(
    { jobId: claimed.job.id, processed: claimed.job.processed, totalFiles: claimed.job.totalFiles, remaining: claimed.pending.length },
    "Resuming interrupted Drive import",
  );
  runImport(store, claimed.job, claimed.folderId, claimed.userId, scanFinished ? claimed.pending : null);
  return true;
}

/**
 * Retries the latest import's failed files and continues any files it never
 * reached, without downloading the rest again. False when an import is still
 * running or there is nothing to retry.
 */
export async function retryDriveImport(): Promise<{ started: boolean; job: DriveImportJob | null }> {
  const store = await getStore();
  if (isRunningHere()) return { started: false, job: state.job };
  const reopened = await store.reopenForRetry();
  if (!reopened) return { started: false, job: await store.latestJob() };
  logger.info({ jobId: reopened.id }, "Retrying a Drive import's failed and remaining files");
  if (!(await resumeDriveImport())) watchForInterruptedImport();
  return { started: true, job: state.job ?? reopened };
}

let resumerStarted = false;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;

/** Checks again in a minute, unless a check is already due. */
function watchForInterruptedImport() {
  if (!resumerStarted || resumeTimer || state.stopping) return;
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    void checkForInterruptedImport();
  }, RESUME_CHECK_MS);
  resumeTimer.unref?.();
}

async function checkForInterruptedImport() {
  try {
    if (isRunningHere() || (await resumeDriveImport())) return;
    const latest = await (await getStore()).latestJob();
    if (latest && !latest.finishedAt) watchForInterruptedImport();
  } catch (err) {
    logger.error({ err }, "Drive import resume check failed");
    watchForInterruptedImport();
  }
}

/**
 * Resumes an interrupted import on server start. Keeps checking each minute only
 * while an import is unfinished, so an idle server lets the database sleep.
 */
export function startDriveImportResumer() {
  resumerStarted = true;
  void checkForInterruptedImport();
}

/**
 * Graceful shutdown: stop taking new files and hand the import over at once, so
 * the next server resumes it without waiting for the heartbeat to go stale.
 */
export async function stopDriveImport() {
  state.stopping = true;
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = null;
  if (!state.job || state.job.finishedAt) return;
  const store = await getStore();
  await store.release(instanceId);
}
