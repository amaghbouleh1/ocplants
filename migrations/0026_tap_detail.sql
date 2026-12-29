-- contact_taps also records delivery estimates (method 'delivery') and "View in your room" taps (method 'room').
-- detail: for an estimate, the ZIP and the answer shown, e.g. "92602: about $30". The site also adds this column itself (ensureInsights).
ALTER TABLE contact_taps ADD COLUMN detail TEXT;
