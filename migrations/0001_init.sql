-- Destiny Onion MCP D1 schema (shareable reports, opt-in signups, aggregate usage counters)

CREATE TABLE IF NOT EXISTS onion_reports (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  stage TEXT NOT NULL,
  outermost_layer TEXT NOT NULL,
  recommended_path_id TEXT NOT NULL,
  seal_sha256 TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'web',
  brief_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_onion_reports_created ON onion_reports(created_at DESC);

CREATE TABLE IF NOT EXISTS onion_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  x_handle TEXT,
  company_name TEXT,
  outermost_layer TEXT,
  report_id TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_onion_signups_email ON onion_signups(email);

CREATE TABLE IF NOT EXISTS mcp_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  tool_name TEXT,
  source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
