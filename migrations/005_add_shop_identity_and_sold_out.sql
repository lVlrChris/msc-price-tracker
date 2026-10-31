ALTER TABLE shop_snapshots
  ADD COLUMN shop_title  TEXT,
  ADD COLUMN seller_name TEXT;

-- Greyed-out rows are items that already sold at that price.
ALTER TABLE price_records
  ADD COLUMN sold_out BOOLEAN NOT NULL DEFAULT false;
