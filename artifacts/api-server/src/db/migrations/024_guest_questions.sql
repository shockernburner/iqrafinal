-- Visitors who haven't signed up can ask a few questions on Haiku
-- (lib/guest-questions.ts). Their questions are question_usage rows with
-- source 'guest' and no user: guest_id is the random id in the visitor's
-- cookie, ip_hash a salted hash of their IP (never the IP itself).
ALTER TABLE question_usage
  ADD COLUMN IF NOT EXISTS guest_id uuid,
  ADD COLUMN IF NOT EXISTS ip_hash text;

CREATE INDEX IF NOT EXISTS question_usage_guest_idx ON question_usage (guest_id) WHERE guest_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS question_usage_guest_ip_idx ON question_usage (ip_hash, created_at DESC) WHERE ip_hash IS NOT NULL;
