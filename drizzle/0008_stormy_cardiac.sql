DROP INDEX "external_events_user_start_idx";--> statement-breakpoint
DROP INDEX "external_events_calendar_start_idx";--> statement-breakpoint
CREATE INDEX "external_events_user_start_idx" ON "external_events" USING btree ("user_id","starts_at","ends_at") WHERE "external_events"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "external_events_calendar_start_idx" ON "external_events" USING btree ("external_calendar_id","starts_at","ends_at") WHERE "external_events"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "external_events" DROP COLUMN "raw";