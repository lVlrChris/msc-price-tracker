-- Price lines with the thousands spaced out ("1 for 44 999 mesos", "1 for 24, 555 mesos")
-- were left unparsed. Read them the way parsePriceLine (electron/parsing.ts) does now.
UPDATE "price_records"
SET "bundle_size" = substring("raw_price_text" from '^(\d+)\s*for')::int,
    "price" = regexp_replace(
      substring("raw_price_text" from '^\d+\s*for\s*(\d{1,3}(?:,?\s?\d{3})+)\s*mesos'),
      '[,\s]', '', 'g')::int
WHERE "price" IS NULL
  AND "raw_price_text" ~ '^\d+\s*for\s*\d{1,3}(,?\s?\d{3})+\s*mesos';--> statement-breakpoint
-- Empty shop slots read as junk: no price and a name with fewer than two letters ("|").
-- readShop leaves these out now (isEmptySlot); drop the ones saved before.
DELETE FROM "price_records"
WHERE "price" IS NULL
  AND length(regexp_replace("item_name_raw", '[^A-Za-z]', '', 'g')) < 2;
