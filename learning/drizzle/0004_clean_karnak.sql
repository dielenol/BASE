ALTER TABLE "coding_test_attempts" ADD COLUMN "idempotency_key" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "coding_test_attempts" ALTER COLUMN "idempotency_key" DROP DEFAULT;--> statement-breakpoint
CREATE UNIQUE INDEX "coding_test_attempt_user_request_uidx" ON "coding_test_attempts" USING btree ("user_id","idempotency_key");
