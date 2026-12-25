// Reports on guides that no longer exist: deleting a trip used to leave them behind. $remove false only counts them.
MATCH (n:GuideReport)
OPTIONAL MATCH (n)-[:ON]->(g:Guide)
WITH n, count(g) AS guides
WHERE guides = 0
WITH collect(n) AS gone
FOREACH (n IN CASE WHEN $remove THEN gone ELSE [] END | DETACH DELETE n)
RETURN size(gone) AS n
