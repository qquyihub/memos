-- Space RSS subscriptions.
-- Each member-owned token is stored as a SHA-256 digest and is valid only while
-- its owner remains an active member of the associated Space.

CREATE TABLE IF NOT EXISTS space_rss_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  space_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_ts BIGINT NOT NULL DEFAULT (strftime('%s', 'now')),
  FOREIGN KEY (space_id) REFERENCES space(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_space_rss_token_owner
  ON space_rss_token(space_id, user_id, created_ts DESC);
