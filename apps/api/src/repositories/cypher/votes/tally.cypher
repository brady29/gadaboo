// An idea on this trip and its votes, as counts.
MATCH (a:Activity {id: $activityId})-[:FOR]->(:Trip {id: $tripId})
WHERE coalesce(a.hidden, false) = false
OPTIONAL MATCH (:User)-[v:VOTED]->(a)
RETURN a.title AS title, sum(CASE WHEN v.value > 0 THEN 1 ELSE 0 END) AS ups, sum(CASE WHEN v.value < 0 THEN 1 ELSE 0 END) AS downs
