// Takes back the day and time (or only the time) the day draft gave ideas that were already planned.
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(:Stop)-[p:PLANS]->(a:Activity)
WHERE p.drafted IN ['scheduled', 'timed'] AND ($activityIds IS NULL OR a.id IN $activityIds)
// Neo4j reads without locks: writing first locks p, so a change someone makes at the same moment is seen below.
SET p._lock = true
REMOVE p._lock
WITH p, p.drafted AS mark, p.day AS day
WHERE mark IN ['scheduled', 'timed']
SET p.day = CASE WHEN mark = 'scheduled' THEN null ELSE day END, p.startTime = null, p.durationMin = null, p.drafted = null
