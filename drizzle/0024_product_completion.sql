ALTER TYPE "public"."notification_kind" ADD VALUE 'task_due' BEFORE 'test';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'project_review' BEFORE 'test';--> statement-breakpoint
ALTER TYPE "public"."notification_preference_kind" ADD VALUE 'task_due';--> statement-breakpoint
ALTER TYPE "public"."notification_preference_kind" ADD VALUE 'project_review';--> statement-breakpoint
CREATE TABLE "knowledge_favorites" (
	"user_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_favorites_user_id_document_id_pk" PRIMARY KEY("user_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"project_id" uuid,
	"lesson_slug" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_links_target_check" CHECK (("knowledge_links"."project_id" is not null and "knowledge_links"."lesson_slug" is null) or ("knowledge_links"."project_id" is null and "knowledge_links"."lesson_slug" is not null))
);
--> statement-breakpoint
ALTER TABLE "notification_jobs" DROP CONSTRAINT "notification_jobs_source_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_settings_check";--> statement-breakpoint
ALTER TABLE "available_items" ADD COLUMN "status" text DEFAULT 'planned' NOT NULL;--> statement-breakpoint
ALTER TABLE "available_items" ADD COLUMN "linked_entry_id" text;--> statement-breakpoint
ALTER TABLE "learning_study_sessions" ADD COLUMN "source" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_study_sessions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD COLUMN "skipped_occurrence_dates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "day_start_time" text DEFAULT '08:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "day_end_time" text DEFAULT '20:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "weekly_reviews" ADD COLUMN "focus_task_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_favorites" ADD CONSTRAINT "knowledge_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_favorites" ADD CONSTRAINT "knowledge_favorites_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_links" ADD CONSTRAINT "knowledge_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_links" ADD CONSTRAINT "knowledge_links_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_links" ADD CONSTRAINT "knowledge_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_links_project_unique" ON "knowledge_links" USING btree ("user_id","document_id","project_id") WHERE "knowledge_links"."project_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_links_lesson_unique" ON "knowledge_links" USING btree ("user_id","document_id","lesson_slug") WHERE "knowledge_links"."lesson_slug" is not null;--> statement-breakpoint
ALTER TABLE "available_items" ADD CONSTRAINT "available_items_linked_entry_fk" FOREIGN KEY ("user_id","linked_entry_id") REFERENCES "public"."ledger_entries"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "available_items_linked_entry_unique" ON "available_items" USING btree ("user_id","linked_entry_id") WHERE "available_items"."linked_entry_id" is not null;--> statement-breakpoint
ALTER TABLE "available_items" ADD CONSTRAINT "available_items_status_check" CHECK (("available_items"."status" in ('planned', 'cancelled') and "available_items"."linked_entry_id" is null) or ("available_items"."status" = 'linked' and "available_items"."linked_entry_id" is not null));--> statement-breakpoint
ALTER TABLE "learning_study_sessions" ADD CONSTRAINT "learning_study_session_source_check" CHECK ("learning_study_sessions"."source" in ('manual', 'coding_test'));--> statement-breakpoint
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_source_check" CHECK ((
        ("notification_jobs"."kind" = 'time_block_reminder' and "notification_jobs"."source_type" = 'time_block' and "notification_jobs"."source_id" is not null)
        or
        ("notification_jobs"."kind" = 'today_digest' and "notification_jobs"."source_type" = 'today_digest')
        or
        ("notification_jobs"."kind"::text = 'task_due' and "notification_jobs"."source_type" = 'task' and "notification_jobs"."source_id" is not null)
        or
        ("notification_jobs"."kind"::text = 'project_review' and "notification_jobs"."source_type" = 'project' and "notification_jobs"."source_id" is not null)
        or
        ("notification_jobs"."kind" = 'test' and "notification_jobs"."source_type" = 'test' and "notification_jobs"."source_id" is null)
      ));--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_settings_check" CHECK ((
        ("notification_preferences"."kind"::text in ('today_digest', 'task_due', 'project_review') and "notification_preferences"."local_time" is not null and "notification_preferences"."lead_minutes" is null)
        or
        ("notification_preferences"."kind" = 'time_block_reminder' and "notification_preferences"."local_time" is null and "notification_preferences"."lead_minutes" in (5, 10, 15, 30, 60))
      ));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_day_window_check" CHECK ("users"."day_start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "users"."day_end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "users"."day_start_time" < "users"."day_end_time");--> statement-breakpoint
UPDATE "learning_study_sessions" SET "updated_at" = "created_at";--> statement-breakpoint
UPDATE "learning_study_sessions" AS session
SET "source" = 'coding_test'
WHERE session."lesson_id" IS NOT NULL
  AND session."activity_type" = 'practice'
  AND session."note" IN (
    '코딩 테스트 · ' || session."lesson_id" || ' · attempted',
    '코딩 테스트 · ' || session."lesson_id" || ' · review_needed',
    '코딩 테스트 · ' || session."lesson_id" || ' · solved'
  )
  AND EXISTS (
    SELECT 1 FROM "learning_coding_test_attempts" attempt
    WHERE attempt."user_id" = session."user_id" AND attempt."problem_id" = session."lesson_id"
  );
