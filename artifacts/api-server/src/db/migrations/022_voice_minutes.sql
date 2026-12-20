-- Voice call minutes bought in packs (lib/voice-billing.ts).
ALTER TABLE user_entitlements ADD COLUMN IF NOT EXISTS voice_minutes integer NOT NULL DEFAULT 0;

-- One row per voice call, for billing only: how long it has run and how many
-- minutes it has used. No audio or words are stored.
CREATE TABLE IF NOT EXISTS voice_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  seconds numeric NOT NULL DEFAULT 0,
  minutes_charged integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS voice_calls_user_idx ON voice_calls (user_id, updated_at DESC);
