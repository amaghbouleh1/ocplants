-- Log of Instagram accounts followed from @oc_plants by the scheduled follow task (handles of public business accounts only).
-- Used to cap follows per 24 hours and to avoid repeats. Applied to the live database on 2026-12-23.
CREATE TABLE IF NOT EXISTS ig_follows (
  handle TEXT PRIMARY KEY COLLATE NOCASE, category TEXT, city TEXT,
  followed_on TEXT DEFAULT (date('now')), followed_at TEXT DEFAULT (datetime('now'))
);
