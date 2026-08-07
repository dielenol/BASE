ALTER TABLE "card_syncs" ADD COLUMN "pending_reconciliation_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_import_tombstones" ADD COLUMN "reconciliation_status" text;--> statement-breakpoint
UPDATE "ledger_import_tombstones"
SET "reconciliation_status" = 'matched'
WHERE "reason" IN ('cancelled', 'refunded');
