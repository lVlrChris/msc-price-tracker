CREATE TABLE scan_sessions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at      TIMESTAMPTZ,
  source_window TEXT,
  settings      JSONB NOT NULL DEFAULT '{}'
);
