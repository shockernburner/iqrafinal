-- What each answer actually cost in model calls (US$, from the logged token
-- counts), so the admin can see the real average. Null for voice and older rows.
ALTER TABLE question_usage ADD COLUMN IF NOT EXISTS cost_usd numeric;
