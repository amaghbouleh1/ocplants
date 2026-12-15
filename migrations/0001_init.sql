CREATE TABLE IF NOT EXISTS plants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  botanical TEXT,
  price INTEGER,
  status TEXT NOT NULL DEFAULT 'available',   -- available | sold | hidden
  height_in REAL,
  width_in REAL,
  pot_diameter_in REAL,
  pot_height_in REAL,
  vessel TEXT,
  light TEXT,                                   -- low | medium | bright
  care TEXT,                                    -- easy | moderate | attentive
  pet_safety TEXT,                              -- safe | toxic | unknown
  placement TEXT,                               -- indoor | indoor-outdoor | outdoor
  tags TEXT DEFAULT '',                         -- comma separated tag slugs
  notes TEXT,                                   -- private notes / AI hints
  description TEXT,                             -- markdown
  seo_title TEXT,
  meta_description TEXT,
  photos TEXT DEFAULT '[]',                     -- JSON array of R2 keys (full size); thumbs use -sm suffix
  featured INTEGER DEFAULT 0,
  sold_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_plants_status ON plants(status);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT,
  body TEXT,                                    -- markdown
  cover TEXT,                                   -- R2 key
  meta_description TEXT,
  keywords TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',     -- draft | scheduled (live once publish_at passes)
  publish_at TEXT,                              -- ISO date, e.g. 2026-12-18
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_publish ON posts(status, publish_at);

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT, email TEXT, phone TEXT, city TEXT,
  kind TEXT,                                    -- purchase | custom | installation | staging | maintenance | other
  plant_id INTEGER,
  message TEXT,
  handled INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
