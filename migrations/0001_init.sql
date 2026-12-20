-- Celomanca: accounts, sessions, one-time email links, and each user's collection.
-- An issue is "owned" when it has at least one version; there is no stored status to drift.

CREATE TABLE user (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  -- pbkdf2_sha256$<iterations>$<salt b64>$<hash b64>
  password_hash TEXT NOT NULL,
  email_verified_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Only the SHA-256 of the cookie token is stored.
CREATE TABLE session (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_session_user ON session (user_id);

-- Links sent by email: confirm the address, reset the password. Hash only, one use, short life.
CREATE TABLE auth_token (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_token_user ON auth_token (user_id, purpose);

CREATE TABLE series (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  publisher TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'bimonthly', 'irregular')),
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
  UNIQUE (user_id, name)
);
CREATE INDEX idx_series_user ON series (user_id);

-- Only issues with something to remember get a row: owned, skipped, titled or added by hand (bis).
-- Regular numbers between start_number and last_released_number without a row are missing.
CREATE TABLE issue (
  id INTEGER PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series (id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number BETWEEN 0 AND 99999),
  -- '' for regular issues, lower-case letters for special ones ('bis').
  suffix TEXT NOT NULL DEFAULT '' CHECK (suffix = '' OR (length(suffix) <= 10 AND suffix NOT GLOB '*[^a-z]*')),
  title TEXT,
  -- "Not interested": never listed as missing.
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (series_id, number, suffix)
);

-- One row per cover the user owns. Only the versions they load exist: there is no official cover list.
CREATE TABLE issue_version (
  id INTEGER PRIMARY KEY,
  issue_id INTEGER NOT NULL REFERENCES issue (id) ON DELETE CASCADE,
  label TEXT,
  purchased_on TEXT CHECK (purchased_on IS NULL OR purchased_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  price_cents INTEGER CHECK (price_cents IS NULL OR price_cents BETWEEN 0 AND 10000000),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_issue_version_issue ON issue_version (issue_id);
