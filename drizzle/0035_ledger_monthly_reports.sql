CREATE TABLE "ledger_monthly_reports" (
	"user_id" uuid NOT NULL,
	"month" text NOT NULL,
	"content" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revision_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_monthly_reports_user_id_month_pk" PRIMARY KEY("user_id","month"),
	CONSTRAINT "ledger_monthly_reports_month_check" CHECK ("ledger_monthly_reports"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and substring("ledger_monthly_reports"."month", 1, 4)::integer between 1900 and 9998),
	CONSTRAINT "ledger_monthly_reports_revision_check" CHECK ("ledger_monthly_reports"."revision" > 0),
	CONSTRAINT "ledger_monthly_reports_content_check" CHECK (jsonb_typeof("ledger_monthly_reports"."content") = 'object' and "ledger_monthly_reports"."content"->>'month' is not null and "ledger_monthly_reports"."content"->>'month' = "ledger_monthly_reports"."month")
);
--> statement-breakpoint
ALTER TABLE "ledger_monthly_reports" ADD CONSTRAINT "ledger_monthly_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;