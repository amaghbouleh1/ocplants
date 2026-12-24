-- Order of available plants on the shop and home pages (1 = first), set at /admin/arrange.
-- Plants without a number (new listings) show first until they are placed.
ALTER TABLE plants ADD COLUMN shop_rank INTEGER;
-- Start from the order the site already shows, so nothing moves on launch.
UPDATE plants SET shop_rank = (
  SELECT r.n FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY featured DESC, created_at DESC, id) n FROM plants WHERE status='available') r WHERE r.id = plants.id
) WHERE status='available';
