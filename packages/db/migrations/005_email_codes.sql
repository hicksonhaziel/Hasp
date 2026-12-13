ALTER TABLE auth_magic_links ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE auth_magic_links ADD COLUMN IF NOT EXISTS is_code BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_code_lookup ON auth_magic_links(email, created_at DESC) WHERE is_code;
