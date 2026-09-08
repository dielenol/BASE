-- Once clients have written external_ref, prefer this additive forward fix over dropping a used column.
ALTER TABLE transfers ADD COLUMN state text NOT NULL DEFAULT 'posted' CHECK (state IN ('posted', 'reversed'));
