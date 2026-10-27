CREATE TABLE "ledger_scenario_workspaces" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"baseline" jsonb NOT NULL,
	"scenarios" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revision_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_scenario_workspaces_version_check" CHECK ("ledger_scenario_workspaces"."version" = 1),
	CONSTRAINT "ledger_scenario_workspaces_revision_check" CHECK ("ledger_scenario_workspaces"."revision" > 0),
	CONSTRAINT "ledger_scenario_workspaces_baseline_check" CHECK (jsonb_typeof("ledger_scenario_workspaces"."baseline") = 'object'),
	CONSTRAINT "ledger_scenario_workspaces_scenarios_check" CHECK (jsonb_typeof("ledger_scenario_workspaces"."scenarios") = 'array' and jsonb_array_length("ledger_scenario_workspaces"."scenarios") <= 2)
);
--> statement-breakpoint
ALTER TABLE "ledger_scenario_workspaces" ADD CONSTRAINT "ledger_scenario_workspaces_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;