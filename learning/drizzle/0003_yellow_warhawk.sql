CREATE TYPE "public"."coding_test_result" AS ENUM('attempted', 'review_needed', 'solved');--> statement-breakpoint
CREATE TABLE "coding_test_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"problem_id" text NOT NULL,
	"result" "coding_test_result" NOT NULL,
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
	CONSTRAINT "coding_test_attempt_duration_check" CHECK ("coding_test_attempts"."duration_minutes" between 1 and 720),
	CONSTRAINT "coding_test_attempt_review_stage_check" CHECK ("coding_test_attempts"."review_stage" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "coding_test_attempts" ADD CONSTRAINT "coding_test_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coding_test_attempt_user_problem_created_idx" ON "coding_test_attempts" USING btree ("user_id","problem_id","created_at");--> statement-breakpoint
CREATE INDEX "coding_test_attempt_user_result_idx" ON "coding_test_attempts" USING btree ("user_id","result");--> statement-breakpoint
CREATE INDEX "coding_test_attempt_user_review_idx" ON "coding_test_attempts" USING btree ("user_id","review_due_at");