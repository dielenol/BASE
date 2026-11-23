CREATE TABLE "thinking_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"selection_hash" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thinking_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"thought_id" uuid,
	"project_id" uuid,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thinking_project_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"thought_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thinking_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"context" jsonb NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thinking_proposals_status_check" CHECK ("thinking_proposals"."status" in ('pending','applied'))
);
--> statement-breakpoint
CREATE TABLE "thinking_relations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"from_thought_id" uuid NOT NULL,
	"to_thought_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thinking_relations_self_check" CHECK ("thinking_relations"."from_thought_id" <> "thinking_relations"."to_thought_id"),
	CONSTRAINT "thinking_relations_kind_check" CHECK ("thinking_relations"."kind" in ('related','supports','challenges','extends','questions'))
);
--> statement-breakpoint
CREATE TABLE "thinking_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"thought_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thinking_thoughts" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text DEFAULT 'note' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"decision_status" text DEFAULT 'unconfirmed' NOT NULL,
	"confirmed_document_revision" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thinking_thoughts_kind_check" CHECK ("thinking_thoughts"."kind" in ('note','question','evidence','decision')),
	CONSTRAINT "thinking_thoughts_decision_check" CHECK ("thinking_thoughts"."decision_status" in ('unconfirmed','confirmed') and ("thinking_thoughts"."decision_status" <> 'confirmed' or "thinking_thoughts"."confirmed_document_revision" is not null)),
	CONSTRAINT "thinking_thoughts_revision_check" CHECK ("thinking_thoughts"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "agent_conversations" ADD COLUMN "thinking_project_id" uuid;--> statement-breakpoint
-- Referenced composite keys must exist before owner foreign keys.
CREATE UNIQUE INDEX "thinking_proposals_owner_unique" ON "thinking_proposals" USING btree ("id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_thoughts_owner_unique" ON "thinking_thoughts" USING btree ("document_id","user_id");--> statement-breakpoint
ALTER TABLE "thinking_applications" ADD CONSTRAINT "thinking_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_applications" ADD CONSTRAINT "thinking_applications_proposal_owner_fk" FOREIGN KEY ("proposal_id","user_id") REFERENCES "public"."thinking_proposals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_events" ADD CONSTRAINT "thinking_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_project_links" ADD CONSTRAINT "thinking_project_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_project_links" ADD CONSTRAINT "thinking_project_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_project_links" ADD CONSTRAINT "thinking_links_thought_owner_fk" FOREIGN KEY ("thought_id","user_id") REFERENCES "public"."thinking_thoughts"("document_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_proposals" ADD CONSTRAINT "thinking_proposals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_relations" ADD CONSTRAINT "thinking_relations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_relations" ADD CONSTRAINT "thinking_relations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_relations" ADD CONSTRAINT "thinking_relations_from_owner_fk" FOREIGN KEY ("from_thought_id","user_id") REFERENCES "public"."thinking_thoughts"("document_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_relations" ADD CONSTRAINT "thinking_relations_to_owner_fk" FOREIGN KEY ("to_thought_id","user_id") REFERENCES "public"."thinking_thoughts"("document_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_sources" ADD CONSTRAINT "thinking_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_sources" ADD CONSTRAINT "thinking_sources_thought_owner_fk" FOREIGN KEY ("thought_id","user_id") REFERENCES "public"."thinking_thoughts"("document_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_thoughts" ADD CONSTRAINT "thinking_thoughts_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_thoughts" ADD CONSTRAINT "thinking_thoughts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_applications_request_unique" ON "thinking_applications" USING btree ("user_id","request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_applications_proposal_unique" ON "thinking_applications" USING btree ("proposal_id");--> statement-breakpoint
CREATE INDEX "thinking_events_thought_idx" ON "thinking_events" USING btree ("user_id","thought_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_links_membership_unique" ON "thinking_project_links" USING btree ("user_id","thought_id","project_id");--> statement-breakpoint
CREATE INDEX "thinking_links_project_idx" ON "thinking_project_links" USING btree ("user_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_proposals_run_unique" ON "thinking_proposals" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "thinking_proposals_project_idx" ON "thinking_proposals" USING btree ("user_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_relations_edge_unique" ON "thinking_relations" USING btree ("user_id","project_id","from_thought_id","to_thought_id","kind");--> statement-breakpoint
CREATE INDEX "thinking_sources_thought_idx" ON "thinking_sources" USING btree ("user_id","thought_id");--> statement-breakpoint
CREATE INDEX "thinking_thoughts_user_updated_idx" ON "thinking_thoughts" USING btree ("user_id","updated_at");
