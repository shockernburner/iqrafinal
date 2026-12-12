import { pool } from "@workspace/db";
import type {
  ClaimedDriveImport,
  DriveImportJob,
  DriveImportResult,
  DriveImportStore,
  OwnershipCheck,
} from "./drive-import-store";

/** Postgres-backed Drive import progress (tables from migration 018). */

type JobRow = {
  id: string;
  folder_url: string;
  folder_id: string;
  user_id: string;
  status: DriveImportJob["status"];
  started_at: Date;
  finished_at: Date | null;
  total_files: number;
  processed: number;
  imported: number;
  duplicates: number;
  skipped: number;
  failed: number;
  current_file: string | null;
  recent_results: DriveImportResult[];
  error: string | null;
  cancel_requested: boolean;
};

function toJob(row: JobRow): DriveImportJob {
  return {
    id: row.id,
    folderUrl: row.folder_url,
    status: row.status,
    startedAt: row.started_at.toISOString(),
    finishedAt: row.finished_at ? row.finished_at.toISOString() : null,
    totalFiles: row.total_files,
    processed: row.processed,
    imported: row.imported,
    duplicates: row.duplicates,
    skipped: row.skipped,
    failed: row.failed,
    currentFile: row.current_file,
    recentResults: row.recent_results ?? [],
    error: row.error,
  };
}

const FILE_INSERT_BATCH = 1000;

export const pgDriveImportStore: DriveImportStore = {
  async createJob(job, folderId, userId, owner) {
    const result = await pool.query(
      `INSERT INTO drive_import_jobs (id, folder_url, folder_id, user_id, status, started_at, owner, heartbeat_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [job.id, job.folderUrl, folderId, userId, job.status, job.startedAt, owner],
    );
    return result.rowCount === 1;
  },

  async saveFileList(job, owner, files) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE drive_import_jobs
            SET status = $3, total_files = $4, error = $5, heartbeat_at = now()
          WHERE id = $1 AND owner = $2 AND finished_at IS NULL`,
        [job.id, owner, job.status, job.totalFiles, job.error],
      );
      if (updated.rowCount !== 1) {
        await client.query("ROLLBACK");
        return false;
      }
      for (let start = 0; start < files.length; start += FILE_INSERT_BATCH) {
        const batch = files.slice(start, start + FILE_INSERT_BATCH);
        await client.query(
          `INSERT INTO drive_import_files (job_id, position, file_id, name)
           SELECT $1, * FROM unnest($2::int[], $3::text[], $4::text[])
           ON CONFLICT DO NOTHING`,
          [job.id, batch.map((_, i) => start + i), batch.map((f) => f.id), batch.map((f) => f.name)],
        );
      }
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  async markAttempt(jobId, position) {
    await pool.query(
      `UPDATE drive_import_files SET attempts = attempts + 1 WHERE job_id = $1 AND position = $2`,
      [jobId, position],
    );
  },

  async recordFile(job, owner, position, result): Promise<OwnershipCheck> {
    // One statement, so the file's outcome and the job's counters never disagree.
    const res = await pool.query<{ cancel_requested: boolean }>(
      `WITH job AS (
         UPDATE drive_import_jobs
            SET processed = $3, imported = $4, duplicates = $5, skipped = $6, failed = $7,
                current_file = $8, recent_results = $9::jsonb, heartbeat_at = now()
          WHERE id = $1 AND owner = $2 AND finished_at IS NULL
          RETURNING id, cancel_requested
       ), file AS (
         UPDATE drive_import_files f
            SET outcome = $11, detail = $12
           FROM job
          WHERE f.job_id = job.id AND f.position = $10
          RETURNING 1
       )
       SELECT cancel_requested FROM job`,
      [
        job.id, owner, job.processed, job.imported, job.duplicates, job.skipped, job.failed,
        job.currentFile, JSON.stringify(job.recentResults), position, result.outcome, result.detail,
      ],
    );
    const row = res.rows[0];
    return { owned: Boolean(row), cancelRequested: row?.cancel_requested ?? false };
  },

  async finishJob(job, owner) {
    await pool.query(
      `UPDATE drive_import_jobs
          SET status = $3, finished_at = $4, error = $5, current_file = NULL, total_files = $6,
              processed = $7, imported = $8, duplicates = $9, skipped = $10, failed = $11,
              recent_results = $12::jsonb
        WHERE id = $1 AND owner = $2 AND finished_at IS NULL`,
      [
        job.id, owner, job.status, job.finishedAt ?? new Date().toISOString(), job.error, job.totalFiles,
        job.processed, job.imported, job.duplicates, job.skipped, job.failed, JSON.stringify(job.recentResults),
      ],
    );
  },

  async heartbeat(jobId, owner) {
    const res = await pool.query<{ cancel_requested: boolean }>(
      `UPDATE drive_import_jobs SET heartbeat_at = now()
        WHERE id = $1 AND owner = $2 AND finished_at IS NULL
        RETURNING cancel_requested`,
      [jobId, owner],
    );
    const row = res.rows[0];
    return { owned: Boolean(row), cancelRequested: row?.cancel_requested ?? false };
  },

  async requestCancel(staleAfterMs) {
    const res = await pool.query<JobRow>(
      `UPDATE drive_import_jobs
          SET cancel_requested = true,
              status = CASE WHEN heartbeat_at < now() - make_interval(secs => $1) THEN 'cancelled' ELSE status END,
              current_file = CASE WHEN heartbeat_at < now() - make_interval(secs => $1) THEN NULL ELSE current_file END,
              finished_at = CASE WHEN heartbeat_at < now() - make_interval(secs => $1) THEN now() ELSE NULL END
        WHERE finished_at IS NULL
        RETURNING *`,
      [staleAfterMs / 1000],
    );
    return res.rows[0] ? toJob(res.rows[0]) : null;
  },

  async latestJob() {
    const res = await pool.query<JobRow>(
      `SELECT * FROM drive_import_jobs ORDER BY started_at DESC LIMIT 1`,
    );
    return res.rows[0] ? toJob(res.rows[0]) : null;
  },

  async claimStale(owner, staleAfterMs): Promise<ClaimedDriveImport | null> {
    const res = await pool.query<JobRow>(
      `UPDATE drive_import_jobs
          SET owner = $1, heartbeat_at = now(), resume_count = resume_count + 1
        WHERE id = (
                SELECT id FROM drive_import_jobs
                 WHERE finished_at IS NULL AND heartbeat_at < now() - make_interval(secs => $2)
                 LIMIT 1
                 FOR UPDATE SKIP LOCKED
              )
          AND heartbeat_at < now() - make_interval(secs => $2)
        RETURNING *`,
      [owner, staleAfterMs / 1000],
    );
    const row = res.rows[0];
    if (!row) return null;
    if (row.cancel_requested) {
      await pool.query(
        `UPDATE drive_import_jobs SET status = 'cancelled', current_file = NULL, finished_at = now()
          WHERE id = $1 AND owner = $2 AND finished_at IS NULL`,
        [row.id, owner],
      );
      return null;
    }
    const files = await pool.query<{ position: number; file_id: string; name: string; attempts: number }>(
      `SELECT position, file_id, name, attempts FROM drive_import_files
        WHERE job_id = $1 AND outcome IS NULL
        ORDER BY position`,
      [row.id],
    );
    return {
      job: toJob(row),
      folderId: row.folder_id,
      userId: row.user_id,
      pending: files.rows.map((f) => ({ position: f.position, id: f.file_id, name: f.name, attempts: f.attempts })),
    };
  },

  async release(owner) {
    await pool.query(
      `UPDATE drive_import_jobs SET heartbeat_at = 'epoch' WHERE owner = $1 AND finished_at IS NULL`,
      [owner],
    );
  },

  async reopenForRetry() {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const latest = await client.query<JobRow>(
        `SELECT * FROM drive_import_jobs ORDER BY started_at DESC LIMIT 1 FOR UPDATE`,
      );
      const row = latest.rows[0];
      const otherUnfinished = await client.query(`SELECT 1 FROM drive_import_jobs WHERE finished_at IS NULL LIMIT 1`);
      if (!row || !row.finished_at || otherUnfinished.rowCount) {
        await client.query("ROLLBACK");
        return null;
      }
      const reset = await client.query(
        `UPDATE drive_import_files SET outcome = NULL, detail = NULL, attempts = 0
          WHERE job_id = $1 AND outcome = 'failed'`,
        [row.id],
      );
      const failedFiles = reset.rowCount ?? 0;
      const unreached = await client.query(
        `SELECT 1 FROM drive_import_files WHERE job_id = $1 AND outcome IS NULL LIMIT 1`,
        [row.id],
      );
      if (row.status !== "failed" && failedFiles === 0 && !unreached.rowCount) {
        await client.query("ROLLBACK");
        return null;
      }
      const reopened = await client.query<JobRow>(
        `UPDATE drive_import_jobs
            SET failed = failed - $2, processed = processed - $2,
                status = CASE WHEN total_files > 0 THEN 'running' ELSE 'scanning' END,
                finished_at = NULL, error = NULL, current_file = NULL,
                cancel_requested = false, owner = NULL, heartbeat_at = 'epoch'
          WHERE id = $1
          RETURNING *`,
        [row.id, failedFiles],
      );
      await client.query("COMMIT");
      return toJob(reopened.rows[0]!);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },
};
