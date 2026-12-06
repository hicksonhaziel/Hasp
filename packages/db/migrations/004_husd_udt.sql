-- Support live Pudge testnet simulated stablecoin (HUSD xUDT) & Phase 3 event format labels cleanly

ALTER TABLE events DROP CONSTRAINT IF EXISTS events_asset_check;
ALTER TABLE events ADD CONSTRAINT events_asset_check CHECK (asset IN ('CKB', 'HUSD', 'RUSD'));

ALTER TABLE events DROP CONSTRAINT IF EXISTS events_event_type_check;
ALTER TABLE events ADD CONSTRAINT events_event_type_check CHECK (
  event_type IN ('in_person', 'online', 'cohort', 'meetup', 'workshop', 'appointment', 'series')
);
