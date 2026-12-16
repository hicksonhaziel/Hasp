CREATE TABLE IF NOT EXISTS browser_funding (
  lock_args text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  pubkey text UNIQUE NOT NULL,
  tx_hash text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS browser_funding_account ON browser_funding(user_id,created_at);
