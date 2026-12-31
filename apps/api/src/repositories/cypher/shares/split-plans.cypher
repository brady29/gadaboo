// Splitting a place two trips held: this trip's own plans of it move to the trip's copy, as they were.
MATCH (src:Activity {id: $fromId})
// Neo4j reads without locks: writing first locks src, so a plan made or dropped at the same moment waits for this.
SET src._lock = true
REMOVE src._lock
WITH src
MATCH (:Trip {id: $tripId})-[:HAS_ROUTE]->(:Route)-[:HAS_STOP]->(s:Stop)-[old:PLANS]->(src)
MATCH (a:Activity {id: $toId})
MERGE (s)-[p:PLANS]->(a)
SET p.day = old.day, p.startTime = old.startTime, p.durationMin = old.durationMin
DELETE old
