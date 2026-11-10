-- A listing's item now lives on the listing itself, item names included, instead of being
-- looked up by its raw name in item_name_matches every time it's read.
-- Before 0015 a listing's own item could only come from its tooltip, and some of those were
-- left without a source.
UPDATE "price_records" SET "item_source" = 'tooltip'
WHERE "item_id" IS NOT NULL AND "item_source" IS NULL;--> statement-breakpoint
-- Every other listing takes its name's match, and how it was made. A disputed one keeps none.
UPDATE "price_records" p SET "item_id" = m."item_id", "item_source" = m."method"
FROM "item_name_matches" m
WHERE m."name_raw" = p."item_name_raw" AND p."item_source" IS NULL
  AND m."method" IN ('exact', 'prefix', 'fuzzy');--> statement-breakpoint
DROP TABLE "item_name_matches" CASCADE;
