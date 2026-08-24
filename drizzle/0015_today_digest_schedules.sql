CREATE TABLE "today_digest_acknowledgements" (
	"user_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"acknowledged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "today_digest_acknowledgements_user_id_local_date_pk" PRIMARY KEY("user_id","local_date")
);
--> statement-breakpoint
CREATE TABLE "today_digest_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"local_time" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"only_if_unacknowledged" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "today_digest_schedules_local_time_check" CHECK ("today_digest_schedules"."local_time" ~ '^([01][0-9]|2[0-3]):[0-5][05]$')
);
--> statement-breakpoint
ALTER TABLE "notification_jobs" DROP CONSTRAINT "notification_jobs_source_check";--> statement-breakpoint
ALTER TABLE "today_digest_acknowledgements" ADD CONSTRAINT "today_digest_acknowledgements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "today_digest_schedules" ADD CONSTRAINT "today_digest_schedules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "today_digest_schedules_user_time_unique" ON "today_digest_schedules" USING btree ("user_id","local_time");--> statement-breakpoint
CREATE INDEX "today_digest_schedules_user_enabled_idx" ON "today_digest_schedules" USING btree ("user_id","enabled","local_time");--> statement-breakpoint
INSERT INTO "today_digest_schedules" (
	"user_id",
	"local_time",
	"enabled",
	"only_if_unacknowledged"
)
SELECT
	"user_id",
	"local_time",
	true,
	false
FROM "notification_preferences"
WHERE "kind" = 'today_digest'::"notification_preference_kind"
ON CONFLICT ("user_id", "local_time") DO NOTHING;--> statement-breakpoint
UPDATE "notification_jobs" AS "job"
SET
	"source_id" = "schedule"."id",
	"schedule_key" = 'today-digest:' || "schedule"."id"::text || ':' || substring(
		"job"."schedule_key" from '^today-digest:(\d{4}-\d{2}-\d{2})$'
	),
	"updated_at" = now()
FROM "today_digest_schedules" AS "schedule"
WHERE "job"."user_id" = "schedule"."user_id"
	AND "job"."kind" = 'today_digest'::"notification_kind"
	AND "job"."source_id" IS NULL
	AND "job"."schedule_key" ~ '^today-digest:\d{4}-\d{2}-\d{2}$';--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_os_worker') THEN
		GRANT SELECT ON TABLE "today_digest_schedules" TO "life_os_worker";
		GRANT SELECT ON TABLE "today_digest_acknowledgements" TO "life_os_worker";
	END IF;
END
$$;--> statement-breakpoint
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_source_check" CHECK ((
        ("notification_jobs"."kind" = 'time_block_reminder' and "notification_jobs"."source_type" = 'time_block' and "notification_jobs"."source_id" is not null)
        or
        ("notification_jobs"."kind" = 'today_digest' and "notification_jobs"."source_type" = 'today_digest')
        or
        ("notification_jobs"."kind" = 'test' and "notification_jobs"."source_type" = 'test' and "notification_jobs"."source_id" is null)
      ));
