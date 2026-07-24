ALTER TABLE "external_events" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "external_events" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "external_events" ADD COLUMN "transparency" text DEFAULT 'opaque' NOT NULL;--> statement-breakpoint
ALTER TABLE "external_events" ADD COLUMN "self_response_status" text;--> statement-breakpoint
ALTER TABLE "external_events" ADD COLUMN "hangout_link" text;--> statement-breakpoint
ALTER TABLE "external_events" ADD COLUMN "attendees" jsonb;