ALTER TABLE registrations ADD COLUMN IF NOT EXISTS request_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rsvp_request ON registrations(event_id, request_id)
  WHERE request_id IS NOT NULL;
