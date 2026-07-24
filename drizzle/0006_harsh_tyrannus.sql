ALTER TABLE "calendar_mutation_queue" DROP CONSTRAINT "calendar_mutation_queue_external_event_id_external_events_id_fk";
--> statement-breakpoint
DROP INDEX "calendar_mutation_queue_due_idx";--> statement-breakpoint
ALTER TABLE "calendar_mutation_queue" ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_mutation_queue" ADD COLUMN "processing_started_at" timestamp with time zone;--> statement-breakpoint
UPDATE "calendar_mutation_queue"
SET "status" = CASE
  WHEN "completed_at" IS NULL THEN 'pending'
  WHEN "last_error" IS NULL THEN 'succeeded'
  ELSE 'failed'
END;--> statement-breakpoint
ALTER TABLE "external_calendars" ADD COLUMN "operation_lease_token" uuid;--> statement-breakpoint
ALTER TABLE "external_calendars" ADD COLUMN "operation_lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "calendar_mutation_queue" ADD CONSTRAINT "calendar_mutation_queue_external_event_id_external_events_id_fk" FOREIGN KEY ("external_event_id") REFERENCES "public"."external_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_mutation_queue_due_idx" ON "calendar_mutation_queue" USING btree ("status","available_at");
