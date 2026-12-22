-- Packs bought in the Android app through Google Play (lib/google-play.ts) share the
-- purchases table with Stripe: session_id is "play:<purchase token>". store says
-- which shop sold it, store_order_id is Google's order number (GPA....) for
-- support, and voided_at is set when Google refunds the purchase and its credits
-- are taken back.
ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS store text NOT NULL DEFAULT 'stripe',
  ADD COLUMN IF NOT EXISTS store_order_id text,
  ADD COLUMN IF NOT EXISTS voided_at timestamptz;
