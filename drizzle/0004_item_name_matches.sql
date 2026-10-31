CREATE TABLE "item_name_matches" (
	"name_raw" text PRIMARY KEY NOT NULL,
	"item_id" integer NOT NULL,
	"method" text NOT NULL,
	"candidates" smallint NOT NULL,
	"matched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item_name_matches" ADD CONSTRAINT "item_name_matches_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_name_matches_item_id_idx" ON "item_name_matches" USING btree ("item_id");