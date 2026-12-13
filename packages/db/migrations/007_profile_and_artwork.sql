-- Public event and organisation artwork is separate from private account photos.
CREATE TABLE IF NOT EXISTS public_artwork (
  digest TEXT PRIMARY KEY,
  webp BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_photo BYTEA;
