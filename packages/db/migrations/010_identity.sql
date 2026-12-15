CREATE TABLE IF NOT EXISTS account_identities (
  provider text NOT NULL CHECK (provider IN ('google','joyid')),
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(provider,subject),
  UNIQUE(user_id,provider)
);
CREATE TABLE IF NOT EXISTS sign_in_challenges (
  digest text PRIMARY KEY,
  provider text NOT NULL,
  link_user uuid REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sign_in_expiry ON sign_in_challenges(expires_at);
