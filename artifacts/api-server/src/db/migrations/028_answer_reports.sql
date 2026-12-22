-- Answers people reported from the app ("Report" under an answer), as Google
-- Play requires for AI chat apps (lib/answer-reports.ts). A signed-in user's
-- report goes with their account when it is deleted; a visitor's has no user.
CREATE TABLE IF NOT EXISTS answer_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  message_id uuid REFERENCES chat_messages(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('offensive', 'incorrect', 'harmful', 'other')),
  note text,
  question text,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS answer_reports_created_idx ON answer_reports (created_at DESC);
