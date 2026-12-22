-- Answers a user chose to share: anyone with the link can read the answer and
-- the question it answers, never the rest of the chat. Deleting the chat (or
-- the account) removes the link with it.
CREATE TABLE IF NOT EXISTS shared_answers (
  id text PRIMARY KEY,
  message_id uuid NOT NULL UNIQUE REFERENCES chat_messages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
