-- Expected release dates. One known date (the anchor) for one number of the series; the numbers after
-- it follow the frequency on the indicative release day. Empty anchor: worked out from that day.
ALTER TABLE series ADD COLUMN anchor_number INTEGER CHECK (anchor_number IS NULL OR anchor_number BETWEEN 0 AND 100000);
ALTER TABLE series ADD COLUMN anchor_on TEXT;

-- Address of the calendar to subscribe to, one per user. Only the SHA-256 of its token is stored:
-- the address is shown once, and making a new one stops the old.
CREATE TABLE calendar_token (
  user_id INTEGER PRIMARY KEY REFERENCES user (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
