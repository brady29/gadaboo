// ChangeSets of trips that no longer exist: deleting a trip used to leave them behind. $remove false only counts them.
MATCH (n:ChangeSet)
WHERE n.tripId IS NOT NULL
OPTIONAL MATCH (t:Trip {id: n.tripId})
WITH n, t
WHERE t IS NULL
WITH collect(n) AS gone
FOREACH (n IN CASE WHEN $remove THEN gone ELSE [] END | DETACH DELETE n)
RETURN size(gone) AS n
