CREATE TABLE "inventory_slots" (
	"owner" text NOT NULL,
	"tab" text NOT NULL,
	"slot" smallint NOT NULL,
	"state" text NOT NULL,
	"item_id" integer,
	"shared_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quantity" integer,
	"pixels_key" text NOT NULL,
	"picture" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "inventory_slots_owner_tab_slot_pk" PRIMARY KEY("owner","tab","slot")
);
--> statement-breakpoint
CREATE TABLE "inventory_tabs" (
	"owner" text NOT NULL,
	"tab" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "inventory_tabs_owner_tab_pk" PRIMARY KEY("owner","tab")
);
--> statement-breakpoint
ALTER TABLE "inventory_slots" ADD CONSTRAINT "inventory_slots_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;