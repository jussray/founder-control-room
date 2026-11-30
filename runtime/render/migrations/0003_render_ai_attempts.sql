CREATE TABLE IF NOT EXISTS render_ai_attempts (
 id TEXT PRIMARY KEY, project TEXT NOT NULL, utc_day INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('reserved','completed','unconfirmed')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 input_tokens INTEGER, output_tokens INTEGER
);
CREATE INDEX IF NOT EXISTS render_ai_attempts_day ON render_ai_attempts(utc_day);
