CREATE TABLE "training_loot" (
	"session_id" bigint NOT NULL,
	"name" text NOT NULL,
	"item_id" integer,
	"count" integer NOT NULL,
	CONSTRAINT "training_loot_session_id_name_pk" PRIMARY KEY("session_id","name")
);
--> statement-breakpoint
ALTER TABLE "training_sessions" ADD COLUMN "mesos_gained" bigint;--> statement-breakpoint
ALTER TABLE "training_loot" ADD CONSTRAINT "training_loot_session_id_training_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_loot" ADD CONSTRAINT "training_loot_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;