CREATE TABLE "workshop_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"status" text DEFAULT 'assigned' NOT NULL,
	CONSTRAINT "workshop_assignment_status" CHECK ("workshop_assignments"."status" in ('assigned', 'submitted'))
);
--> statement-breakpoint
CREATE TABLE "workshop_lessons" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workshop_progress" (
	"user_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workshop_progress_user_id_lesson_id_pk" PRIMARY KEY("user_id","lesson_id"),
	CONSTRAINT "workshop_progress_status" CHECK ("workshop_progress"."status" in ('started', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "workshop_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "workshop_session_minutes" CHECK ("workshop_sessions"."minutes" between 1 and 600)
);
--> statement-breakpoint
CREATE TABLE "workshop_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"assignment_id" uuid NOT NULL,
	"request_key" uuid NOT NULL,
	"answer" text NOT NULL,
	CONSTRAINT "workshop_submission_request_unique" UNIQUE("user_id","assignment_id","request_key")
);
--> statement-breakpoint
CREATE TABLE "workshop_users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workshop_assignments" ADD CONSTRAINT "workshop_assignments_user_id_workshop_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."workshop_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_assignments" ADD CONSTRAINT "workshop_assignments_lesson_id_workshop_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."workshop_lessons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_progress" ADD CONSTRAINT "workshop_progress_user_id_workshop_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."workshop_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_progress" ADD CONSTRAINT "workshop_progress_lesson_id_workshop_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."workshop_lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_sessions" ADD CONSTRAINT "workshop_sessions_user_id_workshop_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."workshop_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_sessions" ADD CONSTRAINT "workshop_sessions_lesson_id_workshop_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."workshop_lessons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_submissions" ADD CONSTRAINT "workshop_submissions_user_id_workshop_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."workshop_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workshop_submissions" ADD CONSTRAINT "workshop_submissions_assignment_id_workshop_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."workshop_assignments"("id") ON DELETE cascade ON UPDATE no action;