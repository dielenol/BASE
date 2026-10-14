CREATE TABLE "career_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" text DEFAULT 'note' NOT NULL,
	"title" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"occurred_on" date,
	"task_id" uuid,
	"event_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_activities_kind_check" CHECK ("career_activities"."kind" in ('note','interview','assignment','follow_up'))
);
--> statement-breakpoint
CREATE TABLE "career_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company" text NOT NULL,
	"role" text NOT NULL,
	"job_url" text DEFAULT '' NOT NULL,
	"job_description" text DEFAULT '' NOT NULL,
	"deadline" date,
	"interest" text DEFAULT '' NOT NULL,
	"stage" text DEFAULT 'saved' NOT NULL,
	"outcome" text,
	"contact_name" text DEFAULT '' NOT NULL,
	"contact_email" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"submission" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_applications_stage_check" CHECK ("career_applications"."stage" in ('saved','preparing','applied','interviewing','offer','closed')),
	CONSTRAINT "career_applications_outcome_check" CHECK (("career_applications"."stage" = 'closed' and "career_applications"."outcome" is not null and "career_applications"."outcome" in ('accepted','rejected','withdrawn','closed')) or ("career_applications"."stage" <> 'closed' and "career_applications"."outcome" is null))
);
--> statement-breakpoint
CREATE TABLE "career_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pathname" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"original_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "career_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"source" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "career_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"featured_case_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "career_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_publications_kind_check" CHECK ("career_publications"."kind" in ('portfolio','resume') and "career_publications"."snapshot"->>'kind' = "career_publications"."kind")
);
--> statement-breakpoint
CREATE TABLE "career_resume_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"resume_id" uuid,
	"name" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "career_resumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "career_activities" ADD CONSTRAINT "career_activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_activities" ADD CONSTRAINT "career_activities_application_id_career_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."career_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_activities" ADD CONSTRAINT "career_activities_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_activities" ADD CONSTRAINT "career_activities_event_id_external_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."external_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_applications" ADD CONSTRAINT "career_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_assets" ADD CONSTRAINT "career_assets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_cases" ADD CONSTRAINT "career_cases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_profiles" ADD CONSTRAINT "career_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_publications" ADD CONSTRAINT "career_publications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_resume_versions" ADD CONSTRAINT "career_resume_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_resume_versions" ADD CONSTRAINT "career_resume_versions_resume_id_career_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."career_resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_resumes" ADD CONSTRAINT "career_resumes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "career_activities_application_idx" ON "career_activities" USING btree ("user_id","application_id");--> statement-breakpoint
CREATE INDEX "career_applications_user_stage_idx" ON "career_applications" USING btree ("user_id","stage");--> statement-breakpoint
CREATE UNIQUE INDEX "career_assets_pathname_unique" ON "career_assets" USING btree ("pathname");--> statement-breakpoint
CREATE INDEX "career_assets_user_idx" ON "career_assets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "career_cases_user_updated_idx" ON "career_cases" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "career_profiles_user_unique" ON "career_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "career_publications_active_unique" ON "career_publications" USING btree ("user_id","kind") WHERE "career_publications"."active";--> statement-breakpoint
CREATE INDEX "career_resume_versions_user_created_idx" ON "career_resume_versions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "career_resumes_user_updated_idx" ON "career_resumes" USING btree ("user_id","updated_at");