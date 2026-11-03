-- pg_trgm compares text by its three-letter pieces (trigrams), so the item search can
-- find names that are close to what was typed, not only names that contain it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
