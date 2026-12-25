CREATE TABLE IF NOT EXISTS ai_jobs (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','running','done','failed')),
 audio TEXT, note TEXT, result TEXT
);
CREATE INDEX IF NOT EXISTS ai_expiry ON ai_jobs(expires);
CREATE INDEX IF NOT EXISTS ai_pending ON ai_jobs(status, expires);
CREATE TABLE IF NOT EXISTS voice_heartbeat (id INTEGER PRIMARY KEY CHECK(id=1), seen INTEGER NOT NULL);
