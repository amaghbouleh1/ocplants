-- Receipts and invoices. A receipt holds one or more line items (plants or custom lines).
-- token is the unguessable id used in the customer's link (/r/<token>).
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL DEFAULT 'receipt',        -- receipt (paid) | invoice (payment due)
  customer_name TEXT, customer_phone TEXT, customer_email TEXT, customer_city TEXT,
  sale_date TEXT,
  payment_method TEXT,
  delivery_fee REAL DEFAULT 0,
  discount REAL DEFAULT 0,
  tax_rate REAL DEFAULT 0,                     -- percent, e.g. 7.75
  note TEXT,
  sent_sms_at TEXT, sent_email_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS receipt_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_id INTEGER NOT NULL,
  plant_id INTEGER,                            -- null for custom lines
  name TEXT NOT NULL,
  botanical TEXT,
  detail TEXT,                                 -- size / vessel
  photo TEXT,                                  -- photo key at time of sale
  price REAL DEFAULT 0,
  qty INTEGER DEFAULT 1,
  care TEXT,                                   -- care instructions (editable)
  position INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_receipt_items ON receipt_items(receipt_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
