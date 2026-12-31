MATCH (t:Trip {id: $tripId})
CREATE (n:HandyNote)-[:FOR]->(t)
SET n += $props
RETURN n.id AS id
