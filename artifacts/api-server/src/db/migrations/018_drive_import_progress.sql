-- Drive folder imports keep their progress in the database so an import that
-- is interrupted (Autoscale scale-down, redeploy, crash) resumes by itself on
-- the next server start instead of being lost.
CREATE TABLE IF NOT EXISTS drive_import_jobs (
  id uuid PRIMARY KEY,
  folder_url text NOT NULL,
  folder_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  total_files integer NOT NULL DEFAULT 0,
  processed integer NOT NULL DEFAULT 0,
  imported integer NOT NULL DEFAULT 0,
  duplicates integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  current_file text,
  recent_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text,
  cancel_requested boolean NOT NULL DEFAULT false,
  -- The server process currently running the import, and when it last showed
  -- it was alive. A job whose heartbeat goes stale is taken over by another
  -- (or the restarted) server.
  owner uuid,
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  resume_count integer NOT NULL DEFAULT 0
);

-- Only one unfinished import at a time, across all server instances.
CREATE UNIQUE INDEX IF NOT EXISTS drive_import_jobs_one_active
  ON drive_import_jobs ((true)) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS drive_import_jobs_started_at_idx
  ON drive_import_jobs (started_at DESC);

CREATE TABLE IF NOT EXISTS drive_import_files (
  job_id uuid NOT NULL REFERENCES drive_import_jobs(id) ON DELETE CASCADE,
  position integer NOT NULL,
  file_id text NOT NULL,
  name text NOT NULL,
  -- Times this file was in flight; a file that was in flight during repeated
  -- interruptions is marked failed rather than retried forever.
  attempts integer NOT NULL DEFAULT 0,
  outcome text,
  detail text,
  PRIMARY KEY (job_id, position)
);
