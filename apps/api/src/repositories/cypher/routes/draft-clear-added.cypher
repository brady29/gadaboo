// Takes ideas the day draft added off the plan ($activityIds null: all of the route's). One a person changed since has
// no mark and stays.
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(:Stop)-[p:PLANS]->(a:Activity)
WHERE p.drafted = 'added' AND ($activityIds IS NULL OR a.id IN $activityIds)
// Neo4j reads without locks: writing first locks p, so a change someone makes at the same moment is seen below.
SET p._lock = true
REMOVE p._lock
WITH p
WHERE p.drafted = 'added'
DELETE p
