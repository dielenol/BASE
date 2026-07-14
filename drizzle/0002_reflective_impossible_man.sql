ALTER TABLE "projects" ADD COLUMN "last_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "review_interval_days" integer DEFAULT 7 NOT NULL;