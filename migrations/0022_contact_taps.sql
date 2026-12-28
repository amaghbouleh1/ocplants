-- One row per tap on a Text, Call or Email link: when, which page, where the visit came from, and whether the phone alert went out.
-- The site also creates this table itself (ensureInsights in src/insights.js). Rows are deleted after a year.
CREATE TABLE IF NOT EXISTS contact_taps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),    -- UTC
  path TEXT NOT NULL,
  method TEXT NOT NULL,                          -- text | call | email
  source TEXT,                                   -- where this visit came from, in plain words
  first_touch TEXT,                              -- where this browser first came from (same wording as inquiries.source)
  bot TEXT,                                      -- hosting network name when the tap is probably automated
  alert TEXT,                                    -- ntfy's answer: push:ok, push:failed 429, ...
  tries INTEGER NOT NULL DEFAULT 0
);
