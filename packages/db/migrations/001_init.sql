-- Hasp Core Schema (Spec Section 8.3 / Task P1-01)
-- All commitment state changes flow strictly through @hasp/engine and are recorded in audit_log.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organisations (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  accent_color TEXT,
  logo_url TEXT,
  payout_destination TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE,
  telegram_handle TEXT UNIQUE,
  display_name TEXT,
  wallet_pubkey TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY,
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'checkin_staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY,
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL CHECK (event_type IN ('in_person', 'online', 'cohort')),
  location_or_url TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  cover_image_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  mode TEXT NOT NULL CHECK (mode IN ('confirm_to_lock', 'lock_at_rsvp', 'per_session', 'soft_gating', 'baseline_off')),
  deposit_amount_shannons BIGINT NOT NULL CHECK (deposit_amount_shannons >= 0),
  asset TEXT NOT NULL CHECK (asset IN ('CKB', 'RUSD')),
  lock_window_hours INTEGER NOT NULL DEFAULT 36,
  grace_minutes INTEGER NOT NULL DEFAULT 30,
  cancel_cutoff_hours INTEGER NOT NULL DEFAULT 6,
  forfeit_policy TEXT NOT NULL DEFAULT 'organiser' CHECK (forfeit_policy IN ('organiser', 'kickback', 'donation', 'split')),
  experiment_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  experiment_deposit_ratio NUMERIC(4, 3) NOT NULL DEFAULT 0.500,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  session_order INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS registrations (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  attendee_name TEXT NOT NULL,
  attendee_email TEXT,
  telegram_handle TEXT,
  status TEXT NOT NULL CHECK (status IN ('REGISTERED', 'WAITLISTED', 'PROMOTED', 'CANCELLED')),
  waitlist_position INTEGER,
  claim_expires_at TIMESTAMPTZ,
  checkin_secret_nonce TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_registrations_event_status ON registrations(event_id, status);

CREATE TABLE IF NOT EXISTS commitments (
  id UUID PRIMARY KEY,
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  last_idempotency_key TEXT,
  event_starts_at TIMESTAMPTZ NOT NULL,
  event_ends_at TIMESTAMPTZ NOT NULL,
  grace_ends_at TIMESTAMPTZ NOT NULL,
  cancel_cutoff_at TIMESTAMPTZ NOT NULL,
  lock_window_closes_at TIMESTAMPTZ NOT NULL,
  invoice_expires_at TIMESTAMPTZ,
  payment_hash TEXT,
  checkin_id UUID,
  release_latency_ms INTEGER,
  refund_fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_commitments_state ON commitments(state);
CREATE UNIQUE INDEX IF NOT EXISTS idx_commitments_reg_session ON commitments(registration_id, COALESCE(session_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY,
  commitment_id UUID NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  payment_hash TEXT NOT NULL UNIQUE,
  invoice_address TEXT NOT NULL,
  preimage_ciphertext_b64 TEXT NOT NULL,
  preimage_iv_b64 TEXT NOT NULL,
  preimage_auth_tag_b64 TEXT NOT NULL,
  preimage_key_version TEXT NOT NULL DEFAULT 'v1',
  amount_raw TEXT NOT NULL,
  asset TEXT NOT NULL,
  fiber_status TEXT NOT NULL DEFAULT 'Open',
  final_expiry_at TIMESTAMPTZ NOT NULL,
  channel_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checkins (
  id UUID PRIMARY KEY,
  commitment_id UUID NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('venue_qr', 'staff_scan', 'manual_override', 'online_code')),
  token_id TEXT,
  staff_user_id UUID REFERENCES users(id),
  override_reason TEXT,
  soft_signals JSONB NOT NULL DEFAULT '{}'::jsonb,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (commitment_id)
);

CREATE TABLE IF NOT EXISTS used_checkin_nonces (
  nonce_hash TEXT PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payouts (
  id UUID PRIMARY KEY,
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  commitment_id UUID REFERENCES commitments(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('organiser_payout', 'kickback', 'donation', 'refund_fallback')),
  destination TEXT NOT NULL,
  amount_raw TEXT NOT NULL,
  asset TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'SUBMITTED', 'SETTLED', 'FAILED')),
  fiber_payment_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reliability (
  subject_hash TEXT PRIMARY KEY,
  shows_count INTEGER NOT NULL DEFAULT 0,
  noshows_count INTEGER NOT NULL DEFAULT 0,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  registration_id UUID REFERENCES registrations(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'telegram', 'webhook')),
  template TEXT NOT NULL,
  recipient TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'SIMULATED')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY,
  job_type TEXT NOT NULL,
  run_at TIMESTAMPTZ NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'RUNNING', 'DONE', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_due ON jobs(status, run_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  commitment_id UUID NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_kind TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  reason TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_log_commitment ON audit_log(commitment_id, occurred_at);

CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  rpc_url TEXT NOT NULL,
  pubkey TEXT,
  version TEXT,
  last_seen_at TIMESTAMPTZ,
  healthy BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS channels (
  channel_id TEXT PRIMARY KEY,
  node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  peer_pubkey TEXT NOT NULL,
  state_name TEXT NOT NULL,
  local_balance_raw TEXT NOT NULL,
  remote_balance_raw TEXT NOT NULL,
  offered_tlc_balance_raw TEXT NOT NULL,
  received_tlc_balance_raw TEXT NOT NULL,
  pending_tlc_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiments (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  arm TEXT NOT NULL CHECK (arm IN ('deposit', 'reminder_only')),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, registration_id)
);
