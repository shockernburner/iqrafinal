/**
 * Where a Drive import keeps its progress.
 *
 * Production uses Postgres (drive-import-pg-store.ts) so an import survives a
 * server restart and every server instance sees the same status. Tests use the
 * in-memory store below, which follows the same rules.
 */

export type DriveImportResult = {
  fileName: string;
  outcome: "imported" | "duplicate" | "skipped" | "failed";
  detail: string | null;
};

export type DriveImportJob = {
  id: string;
  folderUrl: string;
  status: "scanning" | "running" | "succeeded" | "failed" | "cancelled";
  startedAt: string;
  finishedAt: string | null;
  totalFiles: number;
  processed: number;
  imported: number;
  duplicates: number;
  skipped: number;
  failed: number;
  currentFile: string | null;
  recentResults: DriveImportResult[];
  error: string | null;
};

/** One file of an import's file list, in folder order. */
export type DriveImportFile = { position: number; id: string; name: string; attempts: number };

export type ClaimedDriveImport = {
  job: DriveImportJob;
  folderId: string;
  userId: string;
  /** Files without an outcome yet, in order. Empty when the folder scan never finished. */
  pending: DriveImportFile[];
};

export type OwnershipCheck = { owned: boolean; cancelRequested: boolean };

export interface DriveImportStore {
  /** Saves a new job owned by `owner`. False if another import is unfinished. */
  createJob(job: DriveImportJob, folderId: string, userId: string, owner: string): Promise<boolean>;
  /** Saves the scanned file list and moves the job to "running". False if ownership was lost. */
  saveFileList(job: DriveImportJob, owner: string, files: Array<{ id: string; name: string }>): Promise<boolean>;
  /** Notes that a file is about to be downloaded. */
  markAttempt(jobId: string, position: number): Promise<void>;
  /** Saves one file's outcome together with the job's counters. */
  recordFile(job: DriveImportJob, owner: string, position: number, result: DriveImportResult): Promise<OwnershipCheck>;
  /** Saves the job's final state. */
  finishJob(job: DriveImportJob, owner: string): Promise<void>;
  /** Shows the owner is still alive. */
  heartbeat(jobId: string, owner: string): Promise<OwnershipCheck>;
  /**
   * Asks the unfinished import to stop. If its server has stopped showing signs
   * of life, it is marked cancelled right away. Returns the job, or null if none.
   */
  requestCancel(staleAfterMs: number): Promise<DriveImportJob | null>;
  /** The most recently started import, finished or not. */
  latestJob(): Promise<DriveImportJob | null>;
  /**
   * Takes over an unfinished import whose owner has been silent for
   * `staleAfterMs`. A job that was asked to cancel is marked cancelled instead.
   */
  claimStale(owner: string, staleAfterMs: number): Promise<ClaimedDriveImport | null>;
  /** Hands this owner's unfinished imports over immediately (graceful shutdown). */
  release(owner: string): Promise<void>;
  /**
   * Reopens the latest import if it finished failed or with failed files: its
   * failed files lose their outcome so they are tried again, and the job is left
   * unfinished and unowned for claimStale. Null if another import is unfinished
   * or there is nothing to retry.
   */
  reopenForRetry(): Promise<DriveImportJob | null>;
}

type MemoryJob = {
  job: DriveImportJob;
  folderId: string;
  userId: string;
  owner: string | null;
  heartbeatAt: number;
  cancelRequested: boolean;
  files: Array<DriveImportFile & { outcome: DriveImportResult["outcome"] | null; detail: string | null }>;
};

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryDriveImportStore implements DriveImportStore {
  readonly jobs: MemoryJob[] = [];

  private unfinished() {
    return this.jobs.find((j) => !j.job.finishedAt) ?? null;
  }

  private find(jobId: string, owner: string) {
    const entry = this.jobs.find((j) => j.job.id === jobId);
    return entry && entry.owner === owner && !entry.job.finishedAt ? entry : null;
  }

  async createJob(job: DriveImportJob, folderId: string, userId: string, owner: string) {
    if (this.unfinished()) return false;
    this.jobs.push({ job: clone(job), folderId, userId, owner, heartbeatAt: Date.now(), cancelRequested: false, files: [] });
    return true;
  }

  async saveFileList(job: DriveImportJob, owner: string, files: Array<{ id: string; name: string }>) {
    const entry = this.find(job.id, owner);
    if (!entry) return false;
    entry.files = files.map((f, position) => ({ position, id: f.id, name: f.name, attempts: 0, outcome: null, detail: null }));
    entry.job = clone(job);
    entry.heartbeatAt = Date.now();
    return true;
  }

  async markAttempt(jobId: string, position: number) {
    const file = this.jobs.find((j) => j.job.id === jobId)?.files[position];
    if (file) file.attempts += 1;
  }

  async recordFile(job: DriveImportJob, owner: string, position: number, result: DriveImportResult) {
    const entry = this.find(job.id, owner);
    if (!entry) return { owned: false, cancelRequested: false };
    const file = entry.files[position];
    if (file) {
      file.outcome = result.outcome;
      file.detail = result.detail;
    }
    entry.job = clone(job);
    entry.heartbeatAt = Date.now();
    return { owned: true, cancelRequested: entry.cancelRequested };
  }

  async finishJob(job: DriveImportJob, owner: string) {
    const entry = this.find(job.id, owner);
    if (entry) entry.job = clone(job);
  }

  async heartbeat(jobId: string, owner: string) {
    const entry = this.find(jobId, owner);
    if (!entry) return { owned: false, cancelRequested: false };
    entry.heartbeatAt = Date.now();
    return { owned: true, cancelRequested: entry.cancelRequested };
  }

  async requestCancel(staleAfterMs: number) {
    const entry = this.unfinished();
    if (!entry) return null;
    entry.cancelRequested = true;
    if (Date.now() - entry.heartbeatAt > staleAfterMs) {
      entry.job.status = "cancelled";
      entry.job.currentFile = null;
      entry.job.finishedAt = new Date().toISOString();
    }
    return clone(entry.job);
  }

  async latestJob() {
    const latest = this.jobs[this.jobs.length - 1];
    return latest ? clone(latest.job) : null;
  }

  async claimStale(owner: string, staleAfterMs: number) {
    const entry = this.unfinished();
    if (!entry || Date.now() - entry.heartbeatAt <= staleAfterMs) return null;
    if (entry.cancelRequested) {
      entry.job.status = "cancelled";
      entry.job.currentFile = null;
      entry.job.finishedAt = new Date().toISOString();
      return null;
    }
    entry.owner = owner;
    entry.heartbeatAt = Date.now();
    return {
      job: clone(entry.job),
      folderId: entry.folderId,
      userId: entry.userId,
      pending: entry.files
        .filter((f) => f.outcome === null)
        .map(({ position, id, name, attempts }) => ({ position, id, name, attempts })),
    };
  }

  async release(owner: string) {
    for (const entry of this.jobs) {
      if (entry.owner === owner && !entry.job.finishedAt) entry.heartbeatAt = 0;
    }
  }

  async reopenForRetry() {
    const entry = this.jobs[this.jobs.length - 1];
    if (!entry || !entry.job.finishedAt || this.unfinished()) return null;
    const failed = entry.files.filter((f) => f.outcome === "failed");
    const unreached = entry.files.some((f) => f.outcome === null);
    if (entry.job.status !== "failed" && failed.length === 0 && !unreached) return null;
    for (const file of failed) {
      file.outcome = null;
      file.detail = null;
      file.attempts = 0;
    }
    const job = entry.job;
    job.failed -= failed.length;
    job.processed -= failed.length;
    job.status = job.totalFiles > 0 ? "running" : "scanning";
    job.finishedAt = null;
    job.error = null;
    job.currentFile = null;
    entry.owner = null;
    entry.cancelRequested = false;
    entry.heartbeatAt = 0;
    return clone(job);
  }
}
