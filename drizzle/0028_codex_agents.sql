CREATE TABLE "agent_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"generation" integer NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_events_code_check" CHECK ("agent_events"."code" in ('queued','claimed','retrying','succeeded','failed','cancelled','interrupted'))
);
--> statement-breakpoint
CREATE TABLE "agent_integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"scopes" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"run_id" uuid,
	"planner_token" text NOT NULL,
	"planner_preview" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"selected_task_ids" jsonb,
	"selection_hash" text,
	"execution_request_id" uuid,
	"application_result" jsonb,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_proposals_status_check" CHECK ("agent_proposals"."status" in ('pending','approved','rejected','applied')),
	CONSTRAINT "agent_proposals_selection_check" CHECK (("agent_proposals"."selection_hash" is null and "agent_proposals"."selected_task_ids" is null and "agent_proposals"."execution_request_id" is null) or ("agent_proposals"."selection_hash" is not null and "agent_proposals"."selected_task_ids" is not null and "agent_proposals"."execution_request_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" text DEFAULT 'today_digest' NOT NULL,
	"runtime" text DEFAULT 'sdk' NOT NULL,
	"runtime_version" text DEFAULT '1' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"context" jsonb NOT NULL,
	"result" jsonb,
	"generation" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"worker_id" text,
	"lease_until" timestamp with time zone,
	"deadline_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"cancel_requested_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"error_code" text,
	"event_sequence" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_runs_status_check" CHECK ("agent_runs"."status" in ('queued','running','succeeded','failed','cancelled','interrupted')),
	CONSTRAINT "agent_runs_attempt_check" CHECK ("agent_runs"."attempts" between 0 and 2 and "agent_runs"."generation" >= 0),
	CONSTRAINT "agent_runs_result_check" CHECK (("agent_runs"."status" = 'succeeded' and "agent_runs"."result" is not null) or ("agent_runs"."status" <> 'succeeded' and "agent_runs"."result" is null))
);
--> statement-breakpoint
CREATE TABLE "agent_worker_nonces" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_events" ADD CONSTRAINT "agent_events_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_integrations" ADD CONSTRAINT "agent_integrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_proposals" ADD CONSTRAINT "agent_proposals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_id_user_unique" ON "agent_runs" USING btree ("id","user_id");--> statement-breakpoint
ALTER TABLE "agent_proposals" ADD CONSTRAINT "agent_proposals_run_owner_fk" FOREIGN KEY ("run_id","user_id") REFERENCES "public"."agent_runs"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_events_run_sequence_unique" ON "agent_events" USING btree ("run_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_integrations_token_hash_unique" ON "agent_integrations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "agent_integrations_user_idx" ON "agent_integrations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "agent_proposals_user_created_idx" ON "agent_proposals" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_proposals_execution_unique" ON "agent_proposals" USING btree ("execution_request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_user_request_unique" ON "agent_runs" USING btree ("user_id","request_id");--> statement-breakpoint
CREATE INDEX "agent_runs_queue_idx" ON "agent_runs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "agent_runs_user_created_idx" ON "agent_runs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_worker_nonces_expires_idx" ON "agent_worker_nonces" USING btree ("expires_at");
