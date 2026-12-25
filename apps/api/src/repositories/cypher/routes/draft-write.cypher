// Gives planned ideas their drafted day and time, only where the plan is still as it was read (was, wasDay, wasTime): one
// a person changed or took off since is left alone. What the person had set is kept (own...), to put back later.
UNWIND $items AS w
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(:Stop {id: w.stopId})-[p:PLANS]->(:Activity {id: w.activityId})
// Neo4j reads without locks: writing first locks p, so a change someone makes at the same moment is seen below.
SET p._lock = true
REMOVE p._lock
WITH p, w
WHERE coalesce(p.drafted, '') = w.was AND coalesce(p.day, 0) = w.wasDay AND coalesce(p.startTime, '') = w.wasTime
WITH p, w, p.drafted IS NULL AS theirs, p.day AS day, p.startTime AS startTime, p.durationMin AS durationMin
SET p.ownDay = CASE WHEN theirs THEN day ELSE p.ownDay END,
    p.ownTime = CASE WHEN theirs THEN startTime ELSE p.ownTime END,
    p.ownMinutes = CASE WHEN theirs THEN durationMin ELSE p.ownMinutes END
SET p.day = w.day, p.startTime = w.startTime, p.durationMin = w.durationMin, p.drafted = w.mark
RETURN count(p) AS written
