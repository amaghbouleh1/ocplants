-- Delivery tracking on receipts (private): pickup vs delivery, and what the delivery cost you.
ALTER TABLE receipts ADD COLUMN fulfillment TEXT;      -- pickup | delivery
ALTER TABLE receipts ADD COLUMN delivery_cost REAL;    -- gas, helper, truck rental
