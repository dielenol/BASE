ALTER TABLE "credit_cards" ADD COLUMN "import_accounts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD COLUMN "monthly_target_amount" integer;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_monthly_target_amount_check" CHECK ("credit_cards"."monthly_target_amount" >= 0);