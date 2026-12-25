// Plans ideas that had no plan when the draft was worked out. One a person planned since keeps what they chose.
UNWIND $items AS w
MATCH (:Route {id: $routeId})-[:HAS_STOP]->(s:Stop {id: w.stopId})-[:AT]->(:City)<-[:IN]-(a:Activity {id: w.activityId})
MERGE (s)-[p:PLANS]->(a)
ON CREATE SET p.drafted = 'added'
SET p._lock = true
REMOVE p._lock
WITH p, w
WHERE p.drafted = 'added'
SET p.day = w.day, p.startTime = w.startTime, p.durationMin = w.durationMin
RETURN count(p) AS written
