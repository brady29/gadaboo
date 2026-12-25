// Mail a person had held and then added to a trip that no longer exists. The mail is theirs and stays; only the trip's
// id is taken off it, as deleting a trip does now. $remove false only counts them.
MATCH (n:HeldMessage)
WHERE n.tripId IS NOT NULL
OPTIONAL MATCH (t:Trip {id: n.tripId})
WITH n, t
WHERE t IS NULL
WITH collect(n) AS found
FOREACH (n IN CASE WHEN $remove THEN found ELSE [] END | SET n.tripId = null)
RETURN size(found) AS n
