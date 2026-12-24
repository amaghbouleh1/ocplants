-- Give every sold plant a place on the Collected page, keeping the order the page already shows.
-- From here the order is set at /admin/arrange?s=sold; newly sold plants (no number yet) show first.
UPDATE plants SET collected_rank = (
  SELECT r.n FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY collected_rank IS NULL, collected_rank, sold_at DESC, updated_at DESC, id) n FROM plants WHERE status='sold') r WHERE r.id = plants.id
) WHERE status='sold';
UPDATE plants SET collected_rank = NULL WHERE status!='sold';
