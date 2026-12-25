MATCH (n:HandyNote)-[:FOR]->(t:Trip {id: $tripId})
OPTIONAL MATCH (t)-[:HAS_ROUTE]->(:Route)-[:HAS_STOP]->(s:Stop {id: n.stopId})-[:AT]->(c:City)
WITH n, head(collect(c.name)) AS stopName
RETURN properties(n) AS n, stopName
ORDER BY n.createdAt, n.id
