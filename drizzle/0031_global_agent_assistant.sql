CREATE TABLE "agent_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"source_id" text,
	"expected_revision" text,
	"payload_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"application_result" jsonb,
	"applied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_actions_status_check" CHECK ("agent_actions"."status" in ('pending','applied','rejected')),
	CONSTRAINT "agent_actions_kind_check" CHECK ("agent_actions"."kind" in ('knowledge_create','knowledge_update','task_create','task_move')),
	CONSTRAINT "agent_actions_generation_check" CHECK ("agent_actions"."generation" > 0)
);
--> statement-breakpoint
CREATE TABLE "agent_run_sources" (
	"run_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"source_id" text NOT NULL,
	"source" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_run_sources_generation_check" CHECK ("agent_run_sources"."generation" > 0)
);
--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD COLUMN "runtime_usage_total" jsonb;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "progress" jsonb;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_run_owner_fk" FOREIGN KEY ("run_id","user_id") REFERENCES "public"."agent_runs"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_run_sources" ADD CONSTRAINT "agent_run_sources_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_actions_payload_unique" ON "agent_actions" USING btree ("run_id","generation","payload_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_run_sources_ref_unique" ON "agent_run_sources" USING btree ("run_id","generation","source_id");