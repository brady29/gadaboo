MATCH (h:HandyNote)-[:FOR]->(t:Trip {id: $tripId})
OPTIONAL MATCH (t)-[:HAS_ROUTE]->(:Route)-[:HAS_STOP]->(s:Stop {id: h.stopId})-[:AT]->(c:City)
WITH h, head(collect(c.name)) AS stopName
RETURN h {.id, .kind, .label, .value, .secret, .stopId, .createdAt} AS n, stopName
ORDER BY h.createdAt, h.id
