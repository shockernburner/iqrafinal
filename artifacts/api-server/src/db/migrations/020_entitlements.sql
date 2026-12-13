-- Who may ask how many questions, on which model (lib/entitlements.ts).
CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  free_sonnet_used integer NOT NULL DEFAULT 0,
  pack_credits integer NOT NULL DEFAULT 0,
  monthly_free_month text,
  monthly_free_used integer NOT NULL DEFAULT 0,
  plus_until timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_entitlements_subscription_idx ON user_entitlements (stripe_subscription_id);

-- One row per question asked: the Plus fair-use count and the admin's monthly numbers.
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
