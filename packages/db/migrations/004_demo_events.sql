ALTER TABLE events ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE events SET is_demo = TRUE WHERE slug = 'fiber-demo-meetup'
  AND organisation_id IN (SELECT id FROM organisations WHERE slug='hasp-demo-org');
