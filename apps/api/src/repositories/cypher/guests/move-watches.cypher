// The guest's price watches (tickets and areas). Where the account watches one too, its own watch stays as it is.
MATCH (g:User {id: $guestId})
// Neo4j reads without locks: writing first locks the guest, so a claim sent twice at once moves each only once.
SET g._lock = true
REMOVE g._lock
WITH g
MATCH (g)-[w:WATCHES]->(x)
MATCH (u:User {id: $userId})
MERGE (u)-[nw:WATCHES]->(x)
ON CREATE SET nw.since = w.since, nw.baselineCad = w.baselineCad, nw.threshold = w.threshold, nw.targetCad = w.targetCad,
              nw.lastAlertCad = w.lastAlertCad
DELETE w
RETURN count(*) AS n
