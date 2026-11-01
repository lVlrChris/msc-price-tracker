ALTER TABLE "price_records" ADD COLUMN "price_source" text DEFAULT 'ocr' NOT NULL;--> statement-breakpoint
ALTER TABLE "price_records" ADD COLUMN "excluded_at" timestamp with time zone;