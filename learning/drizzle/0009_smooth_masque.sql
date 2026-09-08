CREATE TABLE "curriculum_condition_activations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"curriculum_id" text NOT NULL,
	"requirement_id" text NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curriculum_condition_activations" ADD CONSTRAINT "curriculum_condition_activations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "curriculum_condition_activation_owner_requirement_uidx" ON "curriculum_condition_activations" USING btree ("user_id","curriculum_id","requirement_id");--> statement-breakpoint
CREATE INDEX "curriculum_condition_activation_owner_curriculum_idx" ON "curriculum_condition_activations" USING btree ("user_id","curriculum_id");