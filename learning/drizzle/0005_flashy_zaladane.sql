CREATE TYPE "public"."glossary_recall_result" AS ENUM('again', 'recalled');--> statement-breakpoint
CREATE TABLE "career_stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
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
CREATE TABLE "glossary_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"term_id" text NOT NULL,
	"last_result" "glossary_recall_result" NOT NULL,
	"review_stage" integer DEFAULT 0 NOT NULL,
	"review_due_at" timestamp with time zone NOT NULL,
	"recalled_count" integer DEFAULT 0 NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "glossary_review_stage_check" CHECK ("glossary_reviews"."review_stage" between 0 and 4)
);
--> statement-breakpoint
ALTER TABLE "career_stories" ADD CONSTRAINT "career_stories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_reviews" ADD CONSTRAINT "glossary_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "career_story_user_prompt_uidx" ON "career_stories" USING btree ("user_id","prompt_id");--> statement-breakpoint
CREATE INDEX "career_story_user_updated_idx" ON "career_stories" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_review_user_term_uidx" ON "glossary_reviews" USING btree ("user_id","term_id");--> statement-breakpoint
CREATE INDEX "glossary_review_user_due_idx" ON "glossary_reviews" USING btree ("user_id","review_due_at");