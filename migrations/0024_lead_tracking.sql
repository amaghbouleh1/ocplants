-- One lead source on messages, estimates and sales, with the exact Meta ad when known, so revenue can be set against ad spend.
-- The site also adds these columns itself (ensureLead in src/leads.js).
ALTER TABLE inquiries ADD COLUMN lead_source TEXT;    -- one of LEAD_SOURCES in src/leads.js
ALTER TABLE inquiries ADD COLUMN lead_detail TEXT;
ALTER TABLE inquiries ADD COLUMN ad_id TEXT;          -- entities.id where source='meta_ads'
ALTER TABLE inquiries ADD COLUMN ad_sure INTEGER;     -- 1 confirmed, 0 likely
ALTER TABLE receipts ADD COLUMN ad_id TEXT;
ALTER TABLE receipts ADD COLUMN ad_sure INTEGER;
ALTER TABLE receipts ADD COLUMN estimate_id INTEGER;  -- the estimate this sale came from
ALTER TABLE estimates ADD COLUMN lead_source TEXT;
ALTER TABLE estimates ADD COLUMN lead_detail TEXT;
ALTER TABLE estimates ADD COLUMN ad_id TEXT;
ALTER TABLE estimates ADD COLUMN ad_sure INTEGER;
ALTER TABLE estimates ADD COLUMN inquiry_id INTEGER;  -- the message, text or call that led to it
