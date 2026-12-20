-- Plants given away or sold at cost: shown in Collected, left out of the profit report.
ALTER TABLE plants ADD COLUMN not_a_sale INTEGER DEFAULT 0;
