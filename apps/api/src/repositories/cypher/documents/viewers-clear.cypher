MATCH (:User)-[s:CAN_SEE]->(d:TripDocument {id: $id})
WHERE NOT coalesce(s.userId, '') IN $keep
DELETE s
