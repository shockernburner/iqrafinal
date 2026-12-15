-- Who may ask how many questions, on which model (lib/entitlements.ts).
CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  trial_used integer NOT NULL DEFAULT 0,
  -- The free trial runs from the user's first question.
  trial_started_at timestamptz NOT NULL DEFAULT now(),
  pack_credits integer NOT NULL DEFAULT 0,
  daily_free_day text,
  daily_free_used integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- A database that ran an earlier draft of this table (with Plus) gets the new columns.
ALTER TABLE user_entitlements
  ADD COLUMN IF NOT EXISTS trial_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS daily_free_day text,
  ADD COLUMN IF NOT EXISTS daily_free_used integer NOT NULL DEFAULT 0;

-- One row per question asked: the admin's monthly numbers.
CREATE TABLE IF NOT EXISTS question_usage (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  source text NOT NULL,
  tier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS question_usage_user_created_idx ON question_usage (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS question_usage_created_idx ON question_usage (created_at DESC);

-- Question packs bought (one row per Stripe Checkout session, so credits are added once).
CREATE TABLE IF NOT EXISTS purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL UNIQUE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  product text NOT NULL,
  amount_usd_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
