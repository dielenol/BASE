CREATE TABLE "credit_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"statement_closing_day" integer NOT NULL,
	"payment_day" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_cards_statement_closing_day_check" CHECK ("credit_cards"."statement_closing_day" between 1 and 31),
	CONSTRAINT "credit_cards_payment_day_check" CHECK ("credit_cards"."payment_day" between 1 and 31)
);
--> statement-breakpoint
ALTER TABLE "available_items" ADD COLUMN "credit_card_id" uuid;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "credit_card_id" uuid;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_cards_user_name_unique" ON "credit_cards" USING btree ("user_id","name");--> statement-breakpoint
CREATE INDEX "credit_cards_user_idx" ON "credit_cards" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "available_items" ADD CONSTRAINT "available_items_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "available_items_credit_card_idx" ON "available_items" USING btree ("user_id","credit_card_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_credit_card_idx" ON "ledger_entries" USING btree ("user_id","credit_card_id");
