ALTER TABLE "ledger_entries" ADD COLUMN "recurring_entry_id" text;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "recurring_occurrence_date" date;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "recurring_decision" text;--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_recurring_match_unique" ON "ledger_entries" USING btree ("user_id","recurring_entry_id","recurring_occurrence_date") WHERE "ledger_entries"."recurring_decision" = 'matched';--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_recurring_link_check" CHECK (
      ("ledger_entries"."recurring_entry_id" is null and "ledger_entries"."recurring_occurrence_date" is null and "ledger_entries"."recurring_decision" is null)
      or ("ledger_entries"."recurring_entry_id" is not null and "ledger_entries"."recurring_entry_id" <> "ledger_entries"."id"
        and "ledger_entries"."recurring_occurrence_date" is not null and "ledger_entries"."recurring_decision" is not null
        and "ledger_entries"."recurring_decision" in ('matched', 'separate')
        and "ledger_entries"."repeat" = 'none')
    );