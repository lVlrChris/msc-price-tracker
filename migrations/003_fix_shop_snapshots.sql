ALTER TABLE shop_snapshots
  ALTER COLUMN captured_at TYPE TIMESTAMPTZ USING captured_at AT TIME ZONE 'UTC';

CREATE INDEX shop_snapshots_session_id_idx ON shop_snapshots (session_id);
