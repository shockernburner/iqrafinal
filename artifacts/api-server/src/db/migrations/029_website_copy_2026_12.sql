-- The approved website copy of December 2026: the landing hero and the three
-- "How IQRA sits with you" pillars. They are editable in Admin -> Content and
-- the live site had its own saved text, so the new defaults in
-- artifacts/iqra-assistant/src/lib/site-content.ts would not show without this.
INSERT INTO site_content (key, value, updated_at)
VALUES
  ('hero', '{"title":"Classical wisdom for principled decisions","subtitle":"Walk with clarity. IQRA is your source-grounded AI guide for living, leading, and building with timeless Islamic wisdom."}'::jsonb, now()),
  ('pillars', '[{"title":"Rooted in tradition","body":"Guidance anchored in Al-Maktaba al-Shamela alongside a total library of 8,000+ classical Islamic texts and 1,500,000+ indexed pages—not generic advice or guesswork."},{"title":"Practical direction","body":"Ask real questions about faith, family, halal wealth, and daily ethics—and receive thoughtful, source-backed direction."},{"title":"Careful and consistent","body":"Built to guide, not dictate. IQRA stays faithful to authenticated sources instead of improvising."}]'::jsonb, now())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
