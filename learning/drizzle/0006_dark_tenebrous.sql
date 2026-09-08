CREATE TABLE "competency_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"competency_id" text NOT NULL,
	"criteria_version" integer NOT NULL,
	"demonstrated_depth" integer NOT NULL,
	"status" text NOT NULL,
	"evidence_summary" text NOT NULL,
	"evidence_url" text,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competency_evidence_criteria_version_check" CHECK ("competency_evidence"."criteria_version" >= 1),
	CONSTRAINT "competency_evidence_depth_check" CHECK ("competency_evidence"."demonstrated_depth" between 1 and 4),
	CONSTRAINT "competency_evidence_status_check" CHECK ("competency_evidence"."status" in ('submitted', 'self_verified')),
	CONSTRAINT "competency_evidence_summary_length_check" CHECK (char_length("competency_evidence"."evidence_summary") between 20 and 2000),
	CONSTRAINT "competency_evidence_url_length_check" CHECK ("competency_evidence"."evidence_url" is null or char_length("competency_evidence"."evidence_url") <= 2048),
	CONSTRAINT "competency_evidence_url_protocol_check" CHECK ("competency_evidence"."evidence_url" is null or "competency_evidence"."evidence_url" ~ '^https?://')
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "primary_curriculum_id" text DEFAULT 'frontend-career' NOT NULL;--> statement-breakpoint
ALTER TABLE "competency_evidence" ADD CONSTRAINT "competency_evidence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "competency_evidence_user_competency_completed_idx" ON "competency_evidence" USING btree ("user_id","competency_id","completed_at");