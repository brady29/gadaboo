// How many items a list holds: the shared one (ownerId null) or one member's.
MATCH (i:PackingItem)-[:FOR]->(:Trip {id: $tripId})
WHERE coalesce(i.ownerId, '') = coalesce($ownerId, '')
RETURN count(i) AS n
