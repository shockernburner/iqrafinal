-- Packs bought as a gift for someone else (lib/gifts.ts). The purchase row is the
-- buyer's; the credits go to the recipient. A recipient with an account gets them
-- at once (claimed_at set). Otherwise the gift waits for the one-time code in the
-- gift email: only its SHA-256 is kept, and claiming clears it. email_sent_at stays
-- empty until the gift email is sent, so Stripe's retry of the webhook sends it again.
CREATE TABLE IF NOT EXISTS pack_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL UNIQUE REFERENCES purchases(session_id),
  buyer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  recipient_name text,
  product text NOT NULL,
  credits integer NOT NULL,
  balance text NOT NULL CHECK (balance IN ('questions', 'attachments', 'voice')),
  token_hash text UNIQUE,
  recipient_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  email_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pack_gifts_recipient_email_idx ON pack_gifts (recipient_email);
