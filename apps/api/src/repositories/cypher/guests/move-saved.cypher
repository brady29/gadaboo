// Places the guest saved. Where the account saved one too it is kept once, with the first date.
MATCH (g:User {id: $guestId})
// Neo4j reads without locks: writing first locks the guest, so a claim sent twice at once moves each only once.
SET g._lock = true
REMOVE g._lock
WITH g
MATCH (g)-[s:SAVED]->(x)
MATCH (u:User {id: $userId})
MERGE (u)-[ns:SAVED]->(x)
SET ns.at = CASE WHEN ns.at IS NULL OR s.at < ns.at THEN s.at ELSE ns.at END
DELETE s
RETURN count(*) AS n
