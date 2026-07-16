ALTER TYPE "public"."task_status" ADD VALUE 'skipped';--> statement-breakpoint
DROP INDEX "tasks_series_occurrence_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_series_occurrence_unique" ON "tasks" USING btree ("series_id","series_occurrence_at") WHERE "tasks"."series_id" is not null and "tasks"."parent_task_id" is null;