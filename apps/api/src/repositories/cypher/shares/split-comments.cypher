// Splitting a place two trips held: the comments of this trip's own people (in this trip, and not in the trip that
// keeps the place) move to the trip's copy.
MATCH (src:Activity {id: $fromId})
// Neo4j reads without locks: writing first locks src, so a comment added at the same moment waits for this.
SET src._lock = true
REMOVE src._lock
WITH src
MATCH (u:User)-[:MEMBER_OF]->(:Trip {id: $tripId})
MATCH (u)-[:WROTE]->(cm:Comment)-[old:ON]->(src)
OPTIONAL MATCH (u)-[stays:MEMBER_OF]->(:Trip {id: $homeId})
WITH cm, old, stays
WHERE stays IS NULL
MATCH (a:Activity {id: $toId})
MERGE (cm)-[:ON]->(a)
DELETE old
