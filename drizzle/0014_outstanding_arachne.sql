CREATE TYPE "public"."notification_delivery_status" AS ENUM('pending', 'retrying', 'sent', 'gone', 'dead');--> statement-breakpoint
CREATE TYPE "public"."notification_dispatch_owner" AS ENUM('legacy', 'paused', 'worker');--> statement-breakpoint
CREATE TYPE "public"."notification_job_status" AS ENUM('pending', 'processing', 'sent', 'partial', 'skipped', 'canceled', 'dead');--> statement-breakpoint
CREATE TYPE "public"."notification_kind" AS ENUM('today_digest', 'time_block_reminder', 'test');--> statement-breakpoint
CREATE TYPE "public"."notification_preference_kind" AS ENUM('today_digest', 'time_block_reminder');--> statement-breakpoint
CREATE TYPE "public"."notification_worker_mode" AS ENUM('shadow', 'active');--> statement-breakpoint
CREATE TABLE "notification_dispatch_control" (
	"id" text PRIMARY KEY DEFAULT 'notifications' NOT NULL,
	"owner" "notification_dispatch_owner" DEFAULT 'legacy' NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_job_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"job_revision" integer NOT NULL,
	"subscription_id" uuid,
	"endpoint_hash" text NOT NULL,
	"status" "notification_delivery_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"last_error_code" text,
	"last_error_message" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_job_deliveries_revision_check" CHECK ("notification_job_deliveries"."job_revision" > 0),
	CONSTRAINT "notification_job_deliveries_attempts_check" CHECK ("notification_job_deliveries"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "notification_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "notification_kind" NOT NULL,
	"schedule_key" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" "notification_job_status" DEFAULT 'pending' NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"last_error_code" text,
	"last_error_message" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_jobs_revision_check" CHECK ("notification_jobs"."revision" > 0),
	CONSTRAINT "notification_jobs_attempts_check" CHECK ("notification_jobs"."attempts" >= 0),
	CONSTRAINT "notification_jobs_expiry_check" CHECK ("notification_jobs"."expires_at" > "notification_jobs"."scheduled_at"),
	CONSTRAINT "notification_jobs_source_check" CHECK ((
        ("notification_jobs"."kind" = 'time_block_reminder' and "notification_jobs"."source_type" = 'time_block' and "notification_jobs"."source_id" is not null)
        or
        ("notification_jobs"."kind" = 'today_digest' and "notification_jobs"."source_type" = 'today_digest' and "notification_jobs"."source_id" is null)
        or
        ("notification_jobs"."kind" = 'test' and "notification_jobs"."source_type" = 'test' and "notification_jobs"."source_id" is null)
      )),
	CONSTRAINT "notification_jobs_lease_check" CHECK ((
        ("notification_jobs"."status" = 'processing' and "notification_jobs"."lease_token" is not null and "notification_jobs"."lease_expires_at" is not null)
        or
        ("notification_jobs"."status" <> 'processing' and "notification_jobs"."lease_token" is null and "notification_jobs"."lease_expires_at" is null)
      ))
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid NOT NULL,
	"kind" "notification_preference_kind" NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"local_time" text,
	"lead_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_user_id_kind_pk" PRIMARY KEY("user_id","kind"),
	CONSTRAINT "notification_preferences_settings_check" CHECK ((
        ("notification_preferences"."kind" = 'today_digest' and "notification_preferences"."local_time" is not null and "notification_preferences"."lead_minutes" is null)
        or
        ("notification_preferences"."kind" = 'time_block_reminder' and "notification_preferences"."local_time" is null and "notification_preferences"."lead_minutes" in (5, 10, 15, 30, 60))
      )),
	CONSTRAINT "notification_preferences_local_time_check" CHECK ("notification_preferences"."local_time" is null or "notification_preferences"."local_time" ~ '^([01][0-9]|2[0-3]):[0-5][05]$')
);
--> statement-breakpoint
CREATE TABLE "worker_heartbeats" (
	"instance_id" text PRIMARY KEY NOT NULL,
	"mode" "notification_worker_mode" NOT NULL,
	"source_revision" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_scan_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error_at" timestamp with time zone,
	"last_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_job_deliveries" ADD CONSTRAINT "notification_job_deliveries_job_id_notification_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."notification_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_job_deliveries" ADD CONSTRAINT "notification_job_deliveries_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_job_deliveries_endpoint_unique" ON "notification_job_deliveries" USING btree ("job_id","job_revision","endpoint_hash");--> statement-breakpoint
CREATE INDEX "notification_job_deliveries_due_idx" ON "notification_job_deliveries" USING btree ("status","available_at");--> statement-breakpoint
CREATE INDEX "notification_job_deliveries_job_idx" ON "notification_job_deliveries" USING btree ("job_id","job_revision");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_jobs_user_schedule_unique" ON "notification_jobs" USING btree ("user_id","schedule_key");--> statement-breakpoint
CREATE INDEX "notification_jobs_due_idx" ON "notification_jobs" USING btree ("status","available_at","scheduled_at");--> statement-breakpoint
CREATE INDEX "notification_jobs_lease_idx" ON "notification_jobs" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE INDEX "notification_jobs_user_status_idx" ON "notification_jobs" USING btree ("user_id","status","scheduled_at");--> statement-breakpoint
CREATE INDEX "worker_heartbeats_updated_idx" ON "worker_heartbeats" USING btree ("updated_at");--> statement-breakpoint
INSERT INTO "notification_dispatch_control" ("id", "owner", "updated_by")
VALUES ('notifications', 'legacy', 'migration:0014')
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "notification_preferences" (
	"user_id",
	"kind",
	"enabled",
	"local_time",
	"lead_minutes"
)
SELECT DISTINCT "user_id", 'today_digest'::"notification_preference_kind", true, '10:00', null::integer
FROM "push_subscriptions"
WHERE "expires_at" IS NULL OR "expires_at" > now()
ON CONFLICT ("user_id", "kind") DO NOTHING;--> statement-breakpoint
INSERT INTO "notification_preferences" (
	"user_id",
	"kind",
	"enabled",
	"local_time",
	"lead_minutes"
)
SELECT DISTINCT "user_id", 'time_block_reminder'::"notification_preference_kind", true, null::text, 10
FROM "push_subscriptions"
WHERE "expires_at" IS NULL OR "expires_at" > now()
ON CONFLICT ("user_id", "kind") DO NOTHING;--> statement-breakpoint
WITH "subscribed_users" AS (
	SELECT DISTINCT "users"."id" AS "user_id", "users"."time_zone"
	FROM "users"
	INNER JOIN "push_subscriptions"
		ON "push_subscriptions"."user_id" = "users"."id"
	WHERE "push_subscriptions"."expires_at" IS NULL
		OR "push_subscriptions"."expires_at" > now()
),
"digest_dates" AS (
	SELECT
		"user_id",
		"time_zone",
		((now() AT TIME ZONE "time_zone")::date + 1)::date AS "local_date"
	FROM "subscribed_users"
),
"digest_times" AS (
	SELECT
		"user_id",
		"local_date",
		("local_date" + time '10:00') AT TIME ZONE "time_zone" AS "scheduled_at",
		(("local_date" + 1)::timestamp) AT TIME ZONE "time_zone" AS "next_midnight"
	FROM "digest_dates"
)
INSERT INTO "notification_jobs" (
	"user_id",
	"kind",
	"schedule_key",
	"source_type",
	"source_id",
	"scheduled_at",
	"expires_at",
	"available_at"
)
SELECT
	"user_id",
	'today_digest'::"notification_kind",
	'today-digest:' || to_char("local_date", 'YYYY-MM-DD'),
	'today_digest',
	null::uuid,
	"scheduled_at",
	least("scheduled_at" + interval '4 hours', "next_midnight"),
	"scheduled_at"
FROM "digest_times"
ON CONFLICT ("user_id", "schedule_key") DO NOTHING;--> statement-breakpoint
WITH "subscribed_users" AS (
	SELECT DISTINCT "user_id"
	FROM "push_subscriptions"
	WHERE "expires_at" IS NULL OR "expires_at" > now()
),
"future_blocks" AS (
	SELECT
		"time_blocks"."id",
		"time_blocks"."user_id",
		"time_blocks"."starts_at",
		"notification_deliveries"."sent_at" AS "legacy_sent_at"
	FROM "time_blocks"
	INNER JOIN "subscribed_users"
		ON "subscribed_users"."user_id" = "time_blocks"."user_id"
	INNER JOIN "tasks"
		ON "tasks"."id" = "time_blocks"."task_id"
	LEFT JOIN "notification_deliveries"
		ON "notification_deliveries"."user_id" = "time_blocks"."user_id"
		AND "notification_deliveries"."dedupe_key" = (
			'block:' || "time_blocks"."id"::text || ':' ||
			to_char("time_blocks"."starts_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
		)
	WHERE "time_blocks"."starts_at" > now()
		AND "tasks"."deleted_at" IS NULL
		AND "tasks"."status" NOT IN ('done', 'canceled', 'skipped')
)
INSERT INTO "notification_jobs" (
	"user_id",
	"kind",
	"schedule_key",
	"source_type",
	"source_id",
	"status",
	"scheduled_at",
	"expires_at",
	"available_at",
	"completed_at"
)
SELECT
	"user_id",
	'time_block_reminder'::"notification_kind",
	'time-block:' || "id"::text,
	'time_block',
	"id",
	CASE WHEN "legacy_sent_at" IS NULL THEN 'pending'::"notification_job_status" ELSE 'sent'::"notification_job_status" END,
	"starts_at" - interval '10 minutes',
	"starts_at",
	"starts_at" - interval '10 minutes',
	"legacy_sent_at"
FROM "future_blocks"
ON CONFLICT ("user_id", "schedule_key") DO NOTHING;
