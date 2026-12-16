-- NULL denotes open registration. Existing bounded events retain their waitlists.
ALTER TABLE events ALTER COLUMN capacity DROP NOT NULL;
ALTER TABLE events DROP CONSTRAINT events_asset_check;
ALTER TABLE events ADD CONSTRAINT events_asset_check CHECK (asset IN ('CKB','HUSD','SUSD','RUSD'));
