-- The admin document list looks up each document's latest ingestion job, and
-- the indexing progress card counts jobs per document. Without this index
-- every lookup scanned the whole ingestion_jobs table, so listing tens of
-- thousands of documents never finished loading.
CREATE INDEX IF NOT EXISTS ingestion_jobs_version_created_idx
  ON ingestion_jobs (document_version_id, created_at DESC);

-- The list is shown newest first, one page at a time.
CREATE INDEX IF NOT EXISTS documents_created_at_idx
  ON documents (created_at DESC, id);
