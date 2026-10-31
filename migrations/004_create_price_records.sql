-- Shops scroll instead of having pages, so page_number has no meaning.
ALTER TABLE shop_snapshots DROP COLUMN page_number;

CREATE TABLE price_records (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  snapshot_id    INTEGER NOT NULL REFERENCES shop_snapshots(id) ON DELETE CASCADE,
  slot           SMALLINT NOT NULL,
  item_name_raw  TEXT NOT NULL,
  name_truncated BOOLEAN NOT NULL,
  bundle_size    INTEGER,
  price          INTEGER, -- mesos; NULL when OCR couldn't read the price line
  raw_price_text TEXT NOT NULL,
  ocr_confidence SMALLINT NOT NULL
);

CREATE INDEX price_records_snapshot_id_idx ON price_records (snapshot_id);
CREATE INDEX price_records_item_name_idx ON price_records (item_name_raw);
