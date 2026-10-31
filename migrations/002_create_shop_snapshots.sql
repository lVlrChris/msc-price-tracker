CREATE TABLE shop_snapshots (
    id SERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES scan_sessions(id) ON DELETE CASCADE,
    captured_at TIMESTAMP NOT NULL DEFAULT NOW(),
    page_number INT NOT NULL,
    image_hash TEXT NOT NULL
);