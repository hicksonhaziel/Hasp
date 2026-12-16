ALTER TABLE browser_funding ADD COLUMN asset text NOT NULL DEFAULT 'HUSD'
  CHECK (asset IN ('HUSD','SUSD','CKB','RUSD'));
ALTER TABLE browser_funding DROP CONSTRAINT browser_funding_pkey,
  DROP CONSTRAINT browser_funding_pubkey_key,
  ADD PRIMARY KEY (lock_args,asset), ADD UNIQUE(pubkey,asset);
