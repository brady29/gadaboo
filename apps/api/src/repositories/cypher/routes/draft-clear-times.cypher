// Puts ideas the day draft gave a day or a time back as the person had them.
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(:Stop)-[p:PLANS]->(a:Activity)
WHERE p.drafted IN ['scheduled', 'timed'] AND ($activityIds IS NULL OR a.id IN $activityIds)
// Neo4j reads without locks: writing first locks p, so a change someone makes at the same moment is seen below.
SET p._lock = true
REMOVE p._lock
WITH p
WHERE p.drafted IN ['scheduled', 'timed']
SET p.day = p.ownDay, p.startTime = p.ownTime, p.durationMin = p.ownMinutes
REMOVE p.ownDay, p.ownTime, p.ownMinutes, p.drafted
