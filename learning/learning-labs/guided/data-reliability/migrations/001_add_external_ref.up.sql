ALTER TABLE transfers ADD COLUMN external_ref text;
CREATE UNIQUE INDEX transfers_external_ref_unique ON transfers (external_ref) WHERE external_ref IS NOT NULL;
