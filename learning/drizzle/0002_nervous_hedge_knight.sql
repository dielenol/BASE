ALTER TYPE "public"."ai_run_status" ADD VALUE 'started' BEFORE 'succeeded';--> statement-breakpoint
CREATE TABLE "lesson_check_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"answers" jsonb NOT NULL,
	"score" integer NOT NULL,
	"passed" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN "counts_toward_limit" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD COLUMN "review_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "idempotency_key" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "assignment_instances"
SET "spec" = jsonb_set(
	"spec",
	'{reflectionQuestions}',
	'["이 과제에서 가장 어려웠던 판단과 그 근거는 무엇인가?"]'::jsonb
)
WHERE NOT ("spec" ? 'reflectionQuestions');--> statement-breakpoint
ALTER TABLE "lesson_check_attempts" ADD CONSTRAINT "lesson_check_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_check_user_lesson_created_idx" ON "lesson_check_attempts" USING btree ("user_id","lesson_id","created_at");--> statement-breakpoint
CREATE INDEX "lesson_check_user_passed_idx" ON "lesson_check_attempts" USING btree ("user_id","passed");--> statement-breakpoint
CREATE UNIQUE INDEX "submission_user_assignment_request_uidx" ON "submissions" USING btree ("user_id","assignment_instance_id","idempotency_key");
