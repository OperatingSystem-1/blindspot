-- Live browser <-> local agent sessions for real-time Onion Score population and blank-filling Q&A

CREATE TABLE IF NOT EXISTS onion_sessions (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'waiting',
  company_name TEXT,
  stage TEXT,
  compute_mode TEXT NOT NULL DEFAULT 'local',
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_onion_sessions_updated ON onion_sessions(updated_at DESC);
