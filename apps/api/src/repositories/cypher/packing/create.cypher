MATCH (t:Trip {id: $tripId})
CREATE (i:PackingItem)-[:FOR]->(t)
SET i += $props
RETURN properties(i) AS i
