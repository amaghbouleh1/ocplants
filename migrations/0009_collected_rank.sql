-- Manual order for the Collected page (1 = first). Plants without a number follow, newest sale first.
ALTER TABLE plants ADD COLUMN collected_rank INTEGER;
