-- Yearly series (specials, annuals). SQLite cannot change a CHECK constraint, so the series table is
-- rebuilt with the same columns and rows.
-- D1 keeps foreign keys on, and dropping the old table deletes what points to it (ON DELETE CASCADE
-- runs even with deferred foreign keys; renaming a table rewrites the references of the others). So
-- issues, covers and the links between series are copied aside first and put back with the same ids.
-- The last check fails, and the whole migration is rolled back, if a single row differs.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE keep_series AS SELECT * FROM series;
CREATE TABLE keep_issue AS SELECT * FROM issue;
CREATE TABLE keep_issue_version AS SELECT * FROM issue_version;

CREATE TABLE series_new (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  publisher TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'bimonthly', 'annual', 'irregular')),
  -- Indicative day of the month the issue reaches the newsstand (31 = end of month).
  release_day INTEGER CHECK (release_day BETWEEN 1 AND 31),
  -- Missing issues are counted from here, not from number 1.
  start_number INTEGER NOT NULL DEFAULT 1 CHECK (start_number BETWEEN 0 AND 99999),
  last_released_number INTEGER CHECK (last_released_number BETWEEN 0 AND 99999),
  followed INTEGER NOT NULL DEFAULT 1 CHECK (followed IN (0, 1)),
  -- A series that restarts its numbering (e.g. "second series") points to the previous one.
  previous_series_id INTEGER REFERENCES series (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  anchor_number INTEGER CHECK (anchor_number IS NULL OR anchor_number BETWEEN 0 AND 100000),
  anchor_on TEXT,
  UNIQUE (user_id, name)
);

INSERT INTO series_new (id, user_id, name, publisher, frequency, release_day, start_number, last_released_number, followed,
  previous_series_id, created_at, updated_at, anchor_number, anchor_on)
SELECT id, user_id, name, publisher, frequency, release_day, start_number, last_released_number, followed,
  previous_series_id, created_at, updated_at, anchor_number, anchor_on
FROM keep_series;

DROP TABLE series;
ALTER TABLE series_new RENAME TO series;
CREATE INDEX idx_series_user ON series (user_id);

-- Dropping the old table cleared these: put them back as they were.
UPDATE series SET previous_series_id = (SELECT k.previous_series_id FROM keep_series k WHERE k.id = series.id);
DELETE FROM issue_version;
DELETE FROM issue;
INSERT INTO issue (id, series_id, number, suffix, title, skipped, created_at, updated_at)
SELECT id, series_id, number, suffix, title, skipped, created_at, updated_at FROM keep_issue;
INSERT INTO issue_version (id, issue_id, label, purchased_on, price_cents, created_at, client_ref, photo_type, photo_at)
SELECT id, issue_id, label, purchased_on, price_cents, created_at, client_ref, photo_type, photo_at FROM keep_issue_version;

CREATE TABLE migration_check (ok INTEGER NOT NULL CHECK (ok = 1));
INSERT INTO migration_check (ok) SELECT
  (SELECT count(*) FROM series) = (SELECT count(*) FROM keep_series)
  AND (SELECT count(*) FROM issue) = (SELECT count(*) FROM keep_issue)
  AND (SELECT count(*) FROM issue_version) = (SELECT count(*) FROM keep_issue_version)
  AND NOT EXISTS (SELECT * FROM keep_series EXCEPT SELECT id, user_id, name, publisher, frequency, release_day, start_number,
    last_released_number, followed, previous_series_id, created_at, updated_at, anchor_number, anchor_on FROM series)
  AND NOT EXISTS (SELECT * FROM keep_issue EXCEPT SELECT id, series_id, number, suffix, title, skipped, created_at, updated_at FROM issue)
  AND NOT EXISTS (SELECT * FROM keep_issue_version EXCEPT SELECT id, issue_id, label, purchased_on, price_cents, created_at,
    client_ref, photo_type, photo_at FROM issue_version);

DROP TABLE migration_check;
DROP TABLE keep_issue_version;
DROP TABLE keep_issue;
DROP TABLE keep_series;

PRAGMA defer_foreign_keys = OFF;
