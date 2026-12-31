// Splitting a place two trips held: the votes of this trip's own people (in this trip, and not in the trip that keeps
// the place) move to the trip's copy. Everyone else's stay where they are.
MATCH (src:Activity {id: $fromId})
// Neo4j reads without locks: writing first locks src, so a vote cast at the same moment waits for this.
SET src._lock = true
REMOVE src._lock
WITH src
MATCH (u:User)-[:MEMBER_OF]->(:Trip {id: $tripId})
MATCH (u)-[old:VOTED]->(src)
OPTIONAL MATCH (u)-[stays:MEMBER_OF]->(:Trip {id: $homeId})
WITH u, old, stays
WHERE stays IS NULL
MATCH (a:Activity {id: $toId})
MERGE (u)-[v:VOTED]->(a)
SET v.value = old.value, v.at = old.at
DELETE old
