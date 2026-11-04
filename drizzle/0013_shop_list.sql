CREATE TABLE "shop_list" (
	"item_id" integer PRIMARY KEY NOT NULL,
	"quantity" integer NOT NULL,
	"price" bigint NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop_list" ADD CONSTRAINT "shop_list_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;