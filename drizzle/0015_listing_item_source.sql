ALTER TABLE "price_records" ADD COLUMN "item_source" text;--> statement-breakpoint
-- Until now a listing's own item could only come from its tooltip.
UPDATE "price_records" SET "item_source" = 'tooltip' WHERE "item_id" IS NOT NULL;
