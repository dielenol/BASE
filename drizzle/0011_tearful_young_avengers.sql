CREATE TABLE "ledger_classification_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_id" text NOT NULL,
	"merchant_key" text,
	"before_value" jsonb NOT NULL,
	"after_value" jsonb NOT NULL,
	"reason" text NOT NULL,
	"rule_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_duplicate_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"existing_entry_id" text NOT NULL,
	"candidate_entry_id" text NOT NULL,
	"duplicate_key" text NOT NULL,
	"similarity" integer DEFAULT 100 NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"candidate_aggregation_status" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_import_tombstones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_key" text,
	"fingerprint" text,
	"original_entry_id" text,
	"title" text NOT NULL,
	"amount" integer NOT NULL,
	"date" date NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "card_syncs" ADD COLUMN "suspected_duplicate_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card_syncs" ADD COLUMN "reconciled_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card_syncs" ADD COLUMN "ignored_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card_syncs" ADD COLUMN "file_hash" text;--> statement-breakpoint
ALTER TABLE "card_syncs" ADD COLUMN "parser_version" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "fingerprint" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "duplicate_key" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "merchant_key" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "canonical_merchant" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "classification_source" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "classification_rule_id" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "classification_confidence" integer;--> statement-breakpoint
ALTER TABLE "ledger_classification_history" ADD CONSTRAINT "ledger_classification_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_duplicate_candidates" ADD CONSTRAINT "ledger_duplicate_candidates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_import_tombstones" ADD CONSTRAINT "ledger_import_tombstones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_classification_history_user_entry_idx" ON "ledger_classification_history" USING btree ("user_id","entry_id");--> statement-breakpoint
CREATE INDEX "ledger_classification_history_user_merchant_idx" ON "ledger_classification_history" USING btree ("user_id","merchant_key","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_duplicate_candidates_pair_unique" ON "ledger_duplicate_candidates" USING btree ("user_id","existing_entry_id","candidate_entry_id");--> statement-breakpoint
CREATE INDEX "ledger_duplicate_candidates_user_status_idx" ON "ledger_duplicate_candidates" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "ledger_duplicate_candidates_user_key_idx" ON "ledger_duplicate_candidates" USING btree ("user_id","duplicate_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_import_tombstones_source_key_unique" ON "ledger_import_tombstones" USING btree ("user_id","source","source_key") WHERE "ledger_import_tombstones"."source_key" is not null;--> statement-breakpoint
CREATE INDEX "ledger_import_tombstones_fingerprint_idx" ON "ledger_import_tombstones" USING btree ("user_id","source","fingerprint");--> statement-breakpoint
CREATE INDEX "ledger_import_tombstones_user_created_idx" ON "ledger_import_tombstones" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_user_fingerprint_idx" ON "ledger_entries" USING btree ("user_id","fingerprint");--> statement-breakpoint
CREATE INDEX "ledger_entries_user_duplicate_key_idx" ON "ledger_entries" USING btree ("user_id","duplicate_key");--> statement-breakpoint
CREATE INDEX "ledger_entries_user_merchant_key_idx" ON "ledger_entries" USING btree ("user_id","merchant_key");