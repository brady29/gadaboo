// How far the guest had read each trip's chat. Where the account had read some too, the later of the two.
MATCH (g:User {id: $guestId})
// Neo4j reads without locks: writing first locks the guest, so a claim sent twice at once moves each only once.
SET g._lock = true
REMOVE g._lock
WITH g
MATCH (g)-[r:READ_UP_TO]->(t:Trip)
MATCH (u:User {id: $userId})
MERGE (u)-[nr:READ_UP_TO]->(t)
SET nr.at = CASE WHEN nr.at IS NULL OR nr.at < r.at THEN r.at ELSE nr.at END
DELETE r
RETURN count(*) AS n
