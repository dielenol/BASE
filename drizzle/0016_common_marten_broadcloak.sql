ALTER TABLE "available_items" ADD COLUMN "card_payment_day" integer;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "card_payment_day" integer;--> statement-breakpoint
ALTER TABLE "available_items" ADD CONSTRAINT "available_items_card_payment_day_check" CHECK ("available_items"."card_payment_day" is null or "available_items"."card_payment_day" between 1 and 31);--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_card_payment_day_check" CHECK ("ledger_entries"."card_payment_day" is null or "ledger_entries"."card_payment_day" between 1 and 31);