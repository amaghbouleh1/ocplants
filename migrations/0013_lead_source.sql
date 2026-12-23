-- Where each sale came from (private, never shown to the customer).
ALTER TABLE receipts ADD COLUMN lead_source TEXT;   -- one of LEAD_SOURCES in src/receipts.js
ALTER TABLE receipts ADD COLUMN lead_detail TEXT;   -- optional: which listing, ad, post or person
