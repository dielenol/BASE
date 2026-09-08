CREATE EXTENSION IF NOT EXISTS "pgcrypto";--> statement-breakpoint
-- Drizzle runs migrations in a transaction. Protect both fingerprint updates
-- from concurrent inserts while keeping the unique index in place.
LOCK TABLE "competency_evidence" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
-- Preserve every historical attempt with a deterministic, row-specific hash.
-- The two leading NUL bytes keep this input distinct from summary-NUL-URL.
-- Reset canonical hashes first so moving one to the representative cannot
-- conflict with another row, including when this backfill is run again.
UPDATE "competency_evidence"
SET "evidence_fingerprint" = encode(
	digest(decode('0000', 'hex') || uuid_send("id"), 'sha256'),
	'hex'
);--> statement-breakpoint
WITH "normalized_evidence" AS (
	SELECT
		*,
		encode(
			digest(
				convert_to(
					-- Match JavaScript /\s+/g followed by trim(), including NBSP
					-- and BOM, without treating NEL or zero-width space as whitespace.
					btrim(regexp_replace("evidence_summary", U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g')),
					'UTF8'
				) || decode('00', 'hex') || convert_to(coalesce("evidence_url", ''), 'UTF8'),
				'sha256'
			),
			'hex'
		) AS "canonical_fingerprint"
	FROM "competency_evidence"
), "ranked_evidence" AS (
	SELECT
		"id",
		"canonical_fingerprint",
		row_number() OVER (
			PARTITION BY "user_id", "competency_id", "criteria_version", "status", "canonical_fingerprint"
			ORDER BY "demonstrated_depth" DESC, "completed_at" DESC, "updated_at" DESC, "id" DESC
		) AS "duplicate_rank"
	FROM "normalized_evidence"
)
UPDATE "competency_evidence"
SET "evidence_fingerprint" = "ranked_evidence"."canonical_fingerprint"
FROM "ranked_evidence"
WHERE "competency_evidence"."id" = "ranked_evidence"."id"
	AND "ranked_evidence"."duplicate_rank" = 1;
