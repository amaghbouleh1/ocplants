-- Email list for new-arrival emails. People join in the site footer; past buyers and people who sent an inquiry are added with their own source.
CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  source TEXT NOT NULL DEFAULT 'site',   -- site | customer | inquiry
  token TEXT NOT NULL,                   -- for the unsubscribe link
  created_at TEXT DEFAULT (datetime('now')),
  unsubscribed_at TEXT
);
INSERT OR IGNORE INTO subscribers (email, source, token)
  SELECT lower(trim(customer_email)), 'customer', lower(hex(randomblob(16))) FROM receipts WHERE customer_email LIKE '%_@_%._%' GROUP BY lower(trim(customer_email));
INSERT OR IGNORE INTO subscribers (email, source, token)
  SELECT lower(trim(email)), 'inquiry', lower(hex(randomblob(16))) FROM inquiries WHERE spam IS NULL AND email LIKE '%_@_%._%' GROUP BY lower(trim(email));
