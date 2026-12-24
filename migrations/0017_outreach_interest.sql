-- Which sold piece someone asked to hear about (the "email me when a similar piece arrives" box).
ALTER TABLE subscribers ADD COLUMN interest TEXT;
-- Businesses to introduce OC Plants to. Email addresses come from each business's own public contact page.
CREATE TABLE IF NOT EXISTS outreach (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,              -- interior designer | home stager | realtor | office | storefront | ...
  city TEXT,
  email TEXT UNIQUE COLLATE NOCASE,
  domain TEXT UNIQUE COLLATE NOCASE,   -- website host without www, one row per business
  instagram TEXT,
  source_url TEXT,                     -- the page the email address was published on
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new',  -- new | sent | replied | bounced | unsubscribed
  added_on TEXT DEFAULT (date('now')),
  sent_on TEXT
);
