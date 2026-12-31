// Someone left the trip: their private list goes, and nothing on the shared one is theirs to bring.
MATCH (i:PackingItem)-[:FOR]->(:Trip {id: $tripId})
WHERE i.ownerId = $userId OR i.bringer = $userId
// Neo4j reads without locks: writing first locks the item, so one just given to someone else stays theirs.
SET i._lock = true
REMOVE i._lock
WITH i
SET i.bringer = CASE WHEN i.bringer = $userId THEN null ELSE i.bringer END
WITH i
WHERE i.ownerId = $userId
DETACH DELETE i
