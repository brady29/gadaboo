MATCH (:User {id: $userId})-[v:VOTED]->(a:Activity)-[:FOR]->(:Trip {id: $tripId})
WHERE v.strong = true AND v.value < 0
RETURN a.id AS activityId, a.title AS title
LIMIT 1
