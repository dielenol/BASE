CREATE TABLE "weekly_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"current_step" integer DEFAULT 0 NOT NULL,
	"went_well" text DEFAULT '' NOT NULL,
	"blockers" text DEFAULT '' NOT NULL,
	"focus_items" jsonb DEFAULT '["","",""]'::jsonb NOT NULL,
	"snapshot" jsonb,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_reviews_current_step_check" CHECK ("weekly_reviews"."current_step" between 0 and 5),
	CONSTRAINT "weekly_reviews_completion_snapshot_check" CHECK (("weekly_reviews"."completed_at" is null and "weekly_reviews"."snapshot" is null) or ("weekly_reviews"."completed_at" is not null and "weekly_reviews"."snapshot" is not null))
);
--> statement-breakpoint
ALTER TABLE "weekly_reviews" ADD CONSTRAINT "weekly_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_reviews_user_week_unique" ON "weekly_reviews" USING btree ("user_id","week_start");--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_reviews_user_open_unique" ON "weekly_reviews" USING btree ("user_id") WHERE "weekly_reviews"."completed_at" is null;--> statement-breakpoint
CREATE INDEX "weekly_reviews_user_completed_idx" ON "weekly_reviews" USING btree ("user_id","completed_at");