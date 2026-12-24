-- Columns the scheduled outreach sender fills in: which version went out, its subject, the mail thread, and the greeting name used.
-- Applied to the live database on 2026-12-23. status values: new, sent, replied, optout, bounced, skipped.
ALTER TABLE outreach ADD COLUMN variant TEXT;
ALTER TABLE outreach ADD COLUMN subject TEXT;
ALTER TABLE outreach ADD COLUMN thread_id TEXT;
ALTER TABLE outreach ADD COLUMN first_name TEXT;
