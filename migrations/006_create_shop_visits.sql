-- One visit = you opening one shop and scrolling through it. Captures of the same
-- shop (same title + seller) shortly after each other belong to the same visit.
CREATE TABLE shop_visits (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id   BIGINT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
  shop_title   TEXT NOT NULL,
  seller_name  TEXT NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX shop_visits_session_id_idx ON shop_visits (session_id);

-- Nullable: snapshots saved before visits existed don't belong to one.
ALTER TABLE shop_snapshots
  ADD COLUMN visit_id BIGINT REFERENCES shop_visits(id) ON DELETE CASCADE;

CREATE INDEX shop_snapshots_visit_id_idx ON shop_snapshots (visit_id);
