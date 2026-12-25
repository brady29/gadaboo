// Someone left the trip: their private list goes, and nothing on the shared one is theirs to bring.
MATCH (i:PackingItem)-[:FOR]->(:Trip {id: $tripId})
WHERE i.ownerId = $userId OR i.bringer = $userId
SET i.bringer = null
WITH i
WHERE i.ownerId = $userId
DETACH DELETE i
