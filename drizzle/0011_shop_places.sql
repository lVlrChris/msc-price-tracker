CREATE TABLE "maps" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"street_name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop_visits" ADD COLUMN "map_id" integer;--> statement-breakpoint
ALTER TABLE "shop_visits" ADD COLUMN "map_name_raw" text;--> statement-breakpoint
ALTER TABLE "shop_visits" ADD COLUMN "channel" smallint;--> statement-breakpoint
ALTER TABLE "shop_visits" ADD CONSTRAINT "shop_visits_map_id_maps_id_fk" FOREIGN KEY ("map_id") REFERENCES "public"."maps"("id") ON DELETE set null ON UPDATE no action;