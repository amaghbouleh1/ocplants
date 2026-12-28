-- Outreach emails waiting to go out through the Gmail API (src/outbox.js). The site also creates this table itself.
-- status: preview (shown to Arash, not released) | queued (released) | sending | sent | failed | unknown (Google's answer was lost: never resent) | held
CREATE TABLE IF NOT EXISTS outreach_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'outreach',   -- outreach | test (a test goes only to CONTACT_EMAIL)
  outreach_id INTEGER UNIQUE,              -- one email per business, ever
  to_email TEXT NOT NULL,
  send_on TEXT NOT NULL,                   -- Pacific date; an email not sent that day is never sent late
  variant TEXT, first_name TEXT,
  subject TEXT NOT NULL,
  text TEXT NOT NULL,
  html TEXT,                               -- may show one picture, cid:att0: the site logo, attached by the sender
  status TEXT NOT NULL DEFAULT 'preview',
  error TEXT, message_id TEXT, thread_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at TEXT
);
