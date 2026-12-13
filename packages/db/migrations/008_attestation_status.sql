ALTER TABLE ckb_attestations DROP CONSTRAINT ckb_attestations_status_check;
ALTER TABLE ckb_attestations ADD CONSTRAINT ckb_attestations_status_check
  CHECK (status IN ('OFFCHAIN_ONLY', 'ANCHORED_TIP', 'BROADCAST_ON_CHAIN', 'VERIFIED'));

UPDATE ckb_attestations SET status='OFFCHAIN_ONLY'
WHERE status='ANCHORED_TIP' AND (tip_block_number IS NULL OR tip_block_hash IS NULL);

ALTER TABLE ckb_attestations ADD CONSTRAINT ckb_attestations_tip_required
  CHECK (status <> 'ANCHORED_TIP' OR (tip_block_number IS NOT NULL AND tip_block_hash IS NOT NULL));
