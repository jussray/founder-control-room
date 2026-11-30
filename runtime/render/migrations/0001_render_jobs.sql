CREATE TABLE IF NOT EXISTS render_jobs (
 id TEXT PRIMARY KEY, project TEXT NOT NULL, operation TEXT NOT NULL,
 payload TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('queued','running','succeeded','failed')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER,
 fingerprint TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS render_jobs_ready ON render_jobs(status,available_at,lease_until);
