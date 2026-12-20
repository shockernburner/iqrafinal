-- Attachment credits bought in packs (lib/entitlements.ts). A file costs 1, 3 or 5.
ALTER TABLE user_entitlements ADD COLUMN IF NOT EXISTS attachment_credits integer NOT NULL DEFAULT 0;

-- When a file was last charged, by its SHA-256 only, so a follow-up question
-- about the same file within 5 minutes is not charged again. The file itself
-- is never stored.
CREATE TABLE IF NOT EXISTS attachment_charges (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_sha256 text NOT NULL,
  charged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, file_sha256)
);
