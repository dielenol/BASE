CREATE TABLE "agent_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"runtime_host_id" text,
	"runtime_thread_id" text,
	"last_committed_turn_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_conversations_anchor_check" CHECK (("agent_conversations"."runtime_host_id" is null and "agent_conversations"."runtime_thread_id" is null and "agent_conversations"."last_committed_turn_id" is null) or ("agent_conversations"."runtime_host_id" is not null and "agent_conversations"."runtime_thread_id" is not null and "agent_conversations"."last_committed_turn_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "prompt" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "runtime_binding" jsonb;--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_conversations_id_user_unique" ON "agent_conversations" USING btree ("id","user_id");--> statement-breakpoint
CREATE INDEX "agent_conversations_user_updated_idx" ON "agent_conversations" USING btree ("user_id","updated_at");--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_owner_fk" FOREIGN KEY ("conversation_id","user_id") REFERENCES "public"."agent_conversations"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_conversation_created_idx" ON "agent_runs" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_conversation_active_unique" ON "agent_runs" USING btree ("conversation_id") WHERE "agent_runs"."kind" = 'chat_turn' and "agent_runs"."status" in ('queued','running');--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_kind_check" CHECK (("agent_runs"."kind" = 'today_digest' and "agent_runs"."conversation_id" is null and "agent_runs"."prompt" is null and "agent_runs"."runtime_binding" is null) or ("agent_runs"."kind" = 'chat_turn' and "agent_runs"."conversation_id" is not null and "agent_runs"."prompt" is not null and length("agent_runs"."prompt") between 1 and 4000 and (("agent_runs"."status" = 'succeeded' and "agent_runs"."runtime_binding" is not null) or ("agent_runs"."status" <> 'succeeded' and "agent_runs"."runtime_binding" is null))));