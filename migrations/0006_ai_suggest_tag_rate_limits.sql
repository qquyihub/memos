CREATE TABLE IF NOT EXISTS ai_suggest_tag_rate_limits (
  user_id TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, window_start)
);

CREATE INDEX IF NOT EXISTS idx_ai_suggest_tag_rate_limits_window
  ON ai_suggest_tag_rate_limits(window_start);
