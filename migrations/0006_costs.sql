-- Private cost tracking (never shown on the public site).
ALTER TABLE plants ADD COLUMN plant_cost REAL;      -- what you paid for the plant
ALTER TABLE plants ADD COLUMN pot_cost REAL;        -- what you paid for the pot / vessel
ALTER TABLE plants ADD COLUMN extra_cost REAL;      -- soil, stand, gas, repotting supplies
ALTER TABLE plants ADD COLUMN acquired_at TEXT;     -- date bought (YYYY-MM-DD)
ALTER TABLE plants ADD COLUMN cost_notes TEXT;      -- where from, who sold it
-- Cost of each receipt line at the time of sale, so profit stays right if plant costs change later.
ALTER TABLE receipt_items ADD COLUMN cost REAL;
