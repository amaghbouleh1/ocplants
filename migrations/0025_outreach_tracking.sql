-- Opens and clicks per outreach email (src/outreach-track.js). The site also adds these itself (ensureOutbox in src/outbox.js).
ALTER TABLE outreach_outbox ADD COLUMN track TEXT;   -- random code in this email's links and open-tracking picture, set when it is sent
CREATE UNIQUE INDEX IF NOT EXISTS idx_outbox_track ON outreach_outbox(track);
CREATE TABLE IF NOT EXISTS outreach_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outbox_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                                -- open | click | engaged
  auto TEXT,                                         -- why this was probably not a person; NULL when it probably was
  at TEXT NOT NULL DEFAULT (datetime('now'))         -- UTC. Rows are deleted after a year.
);
CREATE INDEX IF NOT EXISTS idx_outreach_events ON outreach_events(outbox_id, kind);
