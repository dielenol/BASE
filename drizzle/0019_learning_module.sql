CREATE TYPE "public"."learning_ai_run_purpose" AS ENUM('assignment', 'hint', 'feedback');--> statement-breakpoint
CREATE TYPE "public"."learning_ai_run_status" AS ENUM('started', 'succeeded', 'failed', 'fallback');--> statement-breakpoint
CREATE TYPE "public"."learning_assignment_source" AS ENUM('template', 'ai');--> statement-breakpoint
CREATE TYPE "public"."learning_assignment_status" AS ENUM('assigned', 'in_progress', 'submitted', 'needs_revision', 'verified');--> statement-breakpoint
CREATE TYPE "public"."learning_coding_test_result" AS ENUM('attempted', 'review_needed', 'solved');--> statement-breakpoint
CREATE TYPE "public"."learning_glossary_recall_result" AS ENUM('again', 'recalled');--> statement-breakpoint
CREATE TYPE "public"."learning_lesson_status" AS ENUM('not_started', 'in_progress', 'completed', 'skipped');--> statement-breakpoint
CREATE TABLE "learning_ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" "learning_ai_run_purpose" NOT NULL,
	"model_id" text NOT NULL,
	"prompt_version" text NOT NULL,
	"status" "learning_ai_run_status" NOT NULL,
	"counts_toward_limit" boolean DEFAULT true NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"latency_ms" integer NOT NULL,
	"error_code" text,
	"response_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_assignment_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"template_id" text,
	"lesson_id" text NOT NULL,
	"source" "learning_assignment_source" NOT NULL,
	"difficulty" text NOT NULL,
	"spec" jsonb NOT NULL,
	"status" "learning_assignment_status" DEFAULT 'assigned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_career_stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"prompt_id" text NOT NULL,
	"situation" text NOT NULL,
	"alternatives" text NOT NULL,
	"decision" text NOT NULL,
	"evidence" text NOT NULL,
	"outcome" text NOT NULL,
	"remaining_risk" text NOT NULL,
	"source_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_coding_test_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"unit_id" text NOT NULL,
	"problem_id" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"result" "learning_coding_test_result" NOT NULL,
	"language" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"solution_url" text,
	"approach" text NOT NULL,
	"time_complexity" text NOT NULL,
	"space_complexity" text NOT NULL,
	"test_evidence" text NOT NULL,
	"reflection" text NOT NULL,
	"review_stage" integer DEFAULT 0 NOT NULL,
	"review_due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_coding_test_attempt_duration_check" CHECK ("learning_coding_test_attempts"."duration_minutes" between 1 and 720),
	CONSTRAINT "learning_coding_test_attempt_review_stage_check" CHECK ("learning_coding_test_attempts"."review_stage" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "learning_competency_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"competency_id" text NOT NULL,
	"criteria_version" integer NOT NULL,
	"demonstrated_depth" integer NOT NULL,
	"status" text NOT NULL,
	"evidence_summary" text NOT NULL,
	"evidence_url" text,
	"evidence_fingerprint" text DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_competency_evidence_criteria_version_check" CHECK ("learning_competency_evidence"."criteria_version" >= 1),
	CONSTRAINT "learning_competency_evidence_depth_check" CHECK ("learning_competency_evidence"."demonstrated_depth" between 1 and 4),
	CONSTRAINT "learning_competency_evidence_status_check" CHECK ("learning_competency_evidence"."status" in ('submitted', 'self_verified')),
	CONSTRAINT "learning_competency_evidence_summary_length_check" CHECK (char_length("learning_competency_evidence"."evidence_summary") between 20 and 2000),
	CONSTRAINT "learning_competency_evidence_url_length_check" CHECK ("learning_competency_evidence"."evidence_url" is null or char_length("learning_competency_evidence"."evidence_url") <= 2048),
	CONSTRAINT "learning_competency_evidence_url_protocol_check" CHECK ("learning_competency_evidence"."evidence_url" is null or "learning_competency_evidence"."evidence_url" ~ '^https?://'),
	CONSTRAINT "learning_competency_evidence_fingerprint_length_check" CHECK (char_length("learning_competency_evidence"."evidence_fingerprint") = 64)
);
--> statement-breakpoint
CREATE TABLE "learning_curriculum_condition_activations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"curriculum_id" text NOT NULL,
	"requirement_id" text NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_diagnostic_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"scores" jsonb NOT NULL,
	"recommended_module_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_glossary_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"term_id" text NOT NULL,
	"last_result" "learning_glossary_recall_result" NOT NULL,
	"review_stage" integer DEFAULT 0 NOT NULL,
	"review_due_at" timestamp with time zone NOT NULL,
	"recalled_count" integer DEFAULT 0 NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_glossary_review_stage_check" CHECK ("learning_glossary_reviews"."review_stage" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "learning_lesson_check_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_id" text NOT NULL,
	"answers" jsonb NOT NULL,
	"score" integer NOT NULL,
	"passed" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_lesson_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_id" text NOT NULL,
	"status" "learning_lesson_status" DEFAULT 'not_started' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"review_due_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_source_user_id" text,
	"display_name" text DEFAULT 'Owner' NOT NULL,
	"primary_curriculum_id" text DEFAULT 'frontend-career' NOT NULL,
	"weekly_goal_minutes" integer DEFAULT 900 NOT NULL,
	"daily_ai_limit" integer DEFAULT 20 NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_id" text,
	"activity_type" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"note" text,
	"studied_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_instance_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"idempotency_key" uuid DEFAULT gen_random_uuid() NOT NULL,
	"repository_url" text,
	"commit_url" text,
	"pull_request_url" text,
	"implementation_summary" text NOT NULL,
	"code_excerpt" text,
	"test_evidence" text NOT NULL,
	"reflection" text NOT NULL,
	"criteria_checks" jsonb NOT NULL,
	"ai_feedback" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_weekly_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"wins" text NOT NULL,
	"blockers" text NOT NULL,
	"next_plan" text NOT NULL,
	"energy_score" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learning_ai_runs" ADD CONSTRAINT "learning_ai_runs_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_assignment_instances" ADD CONSTRAINT "learning_assignment_instances_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_career_stories" ADD CONSTRAINT "learning_career_stories_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_coding_test_attempts" ADD CONSTRAINT "learning_coding_test_attempts_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_competency_evidence" ADD CONSTRAINT "learning_competency_evidence_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_curriculum_condition_activations" ADD CONSTRAINT "learning_curriculum_condition_activations_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_diagnostic_attempts" ADD CONSTRAINT "learning_diagnostic_attempts_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_glossary_reviews" ADD CONSTRAINT "learning_glossary_reviews_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_lesson_check_attempts" ADD CONSTRAINT "learning_lesson_check_attempts_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_lesson_progress" ADD CONSTRAINT "learning_lesson_progress_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_profiles" ADD CONSTRAINT "learning_profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_study_sessions" ADD CONSTRAINT "learning_study_sessions_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_submissions" ADD CONSTRAINT "learning_submissions_assignment_instance_id_learning_assignment_instances_id_fk" FOREIGN KEY ("assignment_instance_id") REFERENCES "public"."learning_assignment_instances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_submissions" ADD CONSTRAINT "learning_submissions_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_weekly_reviews" ADD CONSTRAINT "learning_weekly_reviews_user_id_learning_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learning_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learning_ai_run_user_created_idx" ON "learning_ai_runs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_assignment_user_template_uidx" ON "learning_assignment_instances" USING btree ("user_id","template_id");--> statement-breakpoint
CREATE INDEX "learning_assignment_user_lesson_idx" ON "learning_assignment_instances" USING btree ("user_id","lesson_id");--> statement-breakpoint
CREATE INDEX "learning_assignment_user_status_idx" ON "learning_assignment_instances" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_career_story_user_prompt_uidx" ON "learning_career_stories" USING btree ("user_id","prompt_id");--> statement-breakpoint
CREATE INDEX "learning_career_story_user_updated_idx" ON "learning_career_stories" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "learning_coding_test_attempt_user_problem_created_idx" ON "learning_coding_test_attempts" USING btree ("user_id","problem_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_coding_test_attempt_user_request_uidx" ON "learning_coding_test_attempts" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "learning_coding_test_attempt_user_result_idx" ON "learning_coding_test_attempts" USING btree ("user_id","result");--> statement-breakpoint
CREATE INDEX "learning_coding_test_attempt_user_review_idx" ON "learning_coding_test_attempts" USING btree ("user_id","review_due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_competency_evidence_owner_attempt_uidx" ON "learning_competency_evidence" USING btree ("user_id","competency_id","criteria_version","status","evidence_fingerprint");--> statement-breakpoint
CREATE INDEX "learning_competency_evidence_user_competency_completed_idx" ON "learning_competency_evidence" USING btree ("user_id","competency_id","completed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_curriculum_condition_activation_owner_requirement_uidx" ON "learning_curriculum_condition_activations" USING btree ("user_id","curriculum_id","requirement_id");--> statement-breakpoint
CREATE INDEX "learning_curriculum_condition_activation_owner_curriculum_idx" ON "learning_curriculum_condition_activations" USING btree ("user_id","curriculum_id");--> statement-breakpoint
CREATE INDEX "learning_diagnostic_user_created_idx" ON "learning_diagnostic_attempts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_glossary_review_user_term_uidx" ON "learning_glossary_reviews" USING btree ("user_id","term_id");--> statement-breakpoint
CREATE INDEX "learning_glossary_review_user_due_idx" ON "learning_glossary_reviews" USING btree ("user_id","review_due_at");--> statement-breakpoint
CREATE INDEX "learning_lesson_check_user_lesson_created_idx" ON "learning_lesson_check_attempts" USING btree ("user_id","lesson_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_lesson_check_user_passed_idx" ON "learning_lesson_check_attempts" USING btree ("user_id","passed");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_lesson_progress_user_lesson_uidx" ON "learning_lesson_progress" USING btree ("user_id","lesson_id");--> statement-breakpoint
CREATE INDEX "learning_lesson_progress_user_status_idx" ON "learning_lesson_progress" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_profile_legacy_source_user_uidx" ON "learning_profiles" USING btree ("legacy_source_user_id");--> statement-breakpoint
CREATE INDEX "learning_study_session_user_date_idx" ON "learning_study_sessions" USING btree ("user_id","studied_on");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_submission_user_assignment_request_uidx" ON "learning_submissions" USING btree ("user_id","assignment_instance_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "learning_submission_assignment_created_idx" ON "learning_submissions" USING btree ("assignment_instance_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_submission_user_created_idx" ON "learning_submissions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_weekly_review_user_week_uidx" ON "learning_weekly_reviews" USING btree ("user_id","week_start");