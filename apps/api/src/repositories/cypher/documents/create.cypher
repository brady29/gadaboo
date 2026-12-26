MATCH (t:Trip {id: $tripId})
CREATE (d:TripDocument)-[:FOR]->(t)
SET d += $props
RETURN d.id AS id
