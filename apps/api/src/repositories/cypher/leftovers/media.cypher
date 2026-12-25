// Photos found for ideas that no longer exist: deleting a trip used to leave them behind. $remove false only counts them.
MATCH (n:MediaCache)
OPTIONAL MATCH (a:Activity {id: n.id})
WITH n, a
WHERE a IS NULL
WITH collect(n) AS gone
FOREACH (n IN CASE WHEN $remove THEN gone ELSE [] END | DETACH DELETE n)
RETURN size(gone) AS n
