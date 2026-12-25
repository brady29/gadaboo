// Puts drafted ideas on their days. One a person planned or changed while the draft was being worked out is left alone:
// the draft may only write a plan it makes here, or one still in the state it read ($items[].mark).
UNWIND $items AS w
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(s:Stop {id: w.stopId})-[:AT]->(:City)<-[:IN]-(a:Activity {id: w.activityId})
MERGE (s)-[p:PLANS]->(a)
ON CREATE SET p.drafted = 'added'
SET p._lock = true
REMOVE p._lock
WITH p, w
WHERE p.drafted = w.mark OR (p.drafted IS NULL AND w.mark = 'scheduled' AND p.day IS NULL)
   OR (p.drafted IS NULL AND w.mark = 'timed' AND p.day = w.day AND p.startTime IS NULL)
SET p.day = w.day, p.startTime = w.startTime, p.durationMin = w.durationMin, p.drafted = w.mark
RETURN count(p) AS written
