-- Plan studio: room photos -> numbered planting plan -> rendered concept views, shared at /p/<token>.
-- doc is the working copy (JSON): photos (with pins and renders), plants, design notes and the private brief.
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',          -- draft | shared
  rev INTEGER NOT NULL DEFAULT 1,
  client_name TEXT,
  doc TEXT NOT NULL DEFAULT '{}',
  estimate_id INTEGER,                           -- the estimate made from this plan, if any
  shared_at TEXT,
  viewed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
-- Instagram likes log (created on the live database in December 2026; recorded here so new copies match).
CREATE TABLE IF NOT EXISTS ig_engagement (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_url TEXT UNIQUE,
  handle TEXT,
  source TEXT,
  phase TEXT,
  social_post_id INTEGER,
  engaged_at TEXT DEFAULT (datetime('now'))
);
