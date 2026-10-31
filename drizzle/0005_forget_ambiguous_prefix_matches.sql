-- Truncated names used to take the first of several items. They now stay unmatched when
-- different names fit; matching on startup re-creates the ones with a single name.
DELETE FROM "item_name_matches" WHERE "method" = 'prefix' AND "candidates" > 1;
