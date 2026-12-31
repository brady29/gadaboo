// Splitting a place two trips held: a save by one of this trip's own people (in this trip, and not in the trip that
// keeps the place) moves to the trip's copy, so it stays on their list of saved places.
MATCH (src:Activity {id: $fromId})
// Neo4j reads without locks: writing first locks src, so a save made at the same moment waits for this.
SET src._lock = true
REMOVE src._lock
WITH src
MATCH (u:User)-[:MEMBER_OF]->(:Trip {id: $tripId})
MATCH (u)-[old:SAVED]->(src)
OPTIONAL MATCH (u)-[stays:MEMBER_OF]->(:Trip {id: $homeId})
WITH u, old, stays
WHERE stays IS NULL
MATCH (a:Activity {id: $toId})
MERGE (u)-[s:SAVED]->(a)
SET s.at = old.at
DELETE old
