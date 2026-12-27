-- Estimates: a room-by-room proposal a client can approve and pay a deposit on, at /e/<token>.
-- doc is the working copy (JSON). approved is the frozen copy the client agreed to; it never changes after approval.
CREATE TABLE IF NOT EXISTS estimates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',        -- draft | sent | approved
  rev INTEGER NOT NULL DEFAULT 1,              -- goes up on every save, so a client can't approve an old version
  customer_name TEXT, customer_phone TEXT, customer_email TEXT, customer_city TEXT,
  valid_until TEXT,
  doc TEXT NOT NULL DEFAULT '{}',
  change_request TEXT, change_requested_at TEXT,
  sent_at TEXT, viewed_at TEXT,
  approved TEXT, approved_name TEXT, approved_at TEXT, approved_ip TEXT, approved_ua TEXT, approved_hash TEXT,
  history TEXT,                                -- earlier approvals, if one was reopened for changes
  deposit_status TEXT,                         -- reported | processing | paid
  deposit_method TEXT, deposit_paid REAL, deposit_paid_at TEXT, stripe_session TEXT, stripe_payment TEXT,
  created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
);
