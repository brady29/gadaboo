// The shared list, and the caller's own private one. Someone else's private items never leave the database.
MATCH (i:PackingItem)-[:FOR]->(:Trip {id: $tripId})
WHERE i.ownerId IS NULL OR i.ownerId = $userId
RETURN properties(i) AS i
ORDER BY i.createdAt, i.id
