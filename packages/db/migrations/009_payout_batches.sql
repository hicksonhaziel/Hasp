-- Reserve each source once, even when an API worker restarts during a transfer.
CREATE TABLE payout_sources (
  commitment_id UUID PRIMARY KEY REFERENCES commitments(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX payout_sources_batch ON payout_sources(batch_id);
ALTER TABLE payouts ADD COLUMN batch_id UUID;
CREATE INDEX payouts_batch ON payouts(batch_id) WHERE batch_id IS NOT NULL;
CREATE UNIQUE INDEX payouts_submitted_invoice ON payouts(fiber_payment_hash)
  WHERE batch_id IS NOT NULL AND status <> 'FAILED';
