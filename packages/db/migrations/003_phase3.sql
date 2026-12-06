-- Hasp Phase 3 Schema Extensions (P1 Differentiators + P2 Stretch — Full Scope)

-- ORG-02: Extended organisation branding fields
ALTER TABLE organisations
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS website_url TEXT NOT NULL DEFAULT '';

-- ORG-18, CHK-05, POL-02..05, REL-02, ENG-11: Event policies, templates, recurring, online codes & sharding
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS online_checkin_code TEXT,
  ADD COLUMN IF NOT EXISTS online_code_revealed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS forfeit_split_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS donation_destination TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS waiver_min_shows INTEGER,
  ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS template_name TEXT,
  ADD COLUMN IF NOT EXISTS recurrence_rule TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS parent_event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shard_channel_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS credit_toward_bill BOOLEAN NOT NULL DEFAULT FALSE;

-- ORG-16, REL-02, CHK-05, POL-05: Experiment arms, waivers, online engagement & credit tracking
ALTER TABLE registrations
  ADD COLUMN IF NOT EXISTS experiment_arm TEXT CHECK (experiment_arm IN ('deposit', 'reminder_only')),
  ADD COLUMN IF NOT EXISTS deposit_waived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS waiver_reason TEXT,
  ADD COLUMN IF NOT EXISTS join_link_clicked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS credit_applied_shannons BIGINT NOT NULL DEFAULT 0;

-- ENG-16 (S9): UDT script metadata on hold invoices
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS udt_type_script JSONB;

-- POL-02/03/04, ENG-15: Kickback & donation payout attribution
ALTER TABLE payouts
  ADD COLUMN IF NOT EXISTS recipient_registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS note TEXT;

-- OPS-04: Runtime feature flags
CREATE TABLE IF NOT EXISTS feature_flags (
  key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- COM-02: Telegram bot identity link & chat state
CREATE TABLE IF NOT EXISTS telegram_links (
  id UUID PRIMARY KEY,
  telegram_user_id TEXT NOT NULL UNIQUE,
  telegram_username TEXT,
  chat_id TEXT NOT NULL,
  email TEXT,
  last_event_slug TEXT,
  registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_telegram_links_email ON telegram_links(email);

-- ATT-14 & REL-03: Attendee notification preferences & reliability opt-out
CREATE TABLE IF NOT EXISTS notification_preferences (
  subject_key TEXT PRIMARY KEY,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  telegram_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  reliability_opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CHK-07 & REL-04: Optional Layer-1 CKB attendance attestation records
CREATE TABLE IF NOT EXISTS ckb_attestations (
  id UUID PRIMARY KEY,
  commitment_id UUID NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  checkin_id UUID REFERENCES checkins(id) ON DELETE SET NULL,
  chain TEXT NOT NULL DEFAULT 'ckt',
  tip_block_number TEXT,
  tip_block_hash TEXT,
  attestation_digest TEXT NOT NULL,
  tx_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('ANCHORED_TIP', 'BROADCAST_ON_CHAIN', 'VERIFIED')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (commitment_id)
);

-- OPS-05: Operational alert log (node outages, drift, webhook delivery)
CREATE TABLE IF NOT EXISTS ops_alerts (
  id UUID PRIMARY KEY,
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARN', 'CRITICAL')),
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  webhook_status TEXT NOT NULL DEFAULT 'LOGGED',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_alerts_created ON ops_alerts(created_at DESC);

-- COM-05: Organiser post-event summary digests
CREATE TABLE IF NOT EXISTS event_digests (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
