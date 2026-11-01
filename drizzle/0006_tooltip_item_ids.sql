ALTER TABLE "price_records" ADD COLUMN "item_id" integer;--> statement-breakpoint
ALTER TABLE "price_records" ADD CONSTRAINT "price_records_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_records_item_id_idx" ON "price_records" USING btree ("item_id");