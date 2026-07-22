ALTER TABLE "documents" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "cover_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "is_home" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "icon" text;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_game_home_unique" ON "documents" USING btree ("game_id") WHERE "documents"."is_home" = true and "documents"."game_id" is not null;--> statement-breakpoint
CREATE INDEX "documents_user_parent_position_idx" ON "documents" USING btree ("user_id","parent_id","position");