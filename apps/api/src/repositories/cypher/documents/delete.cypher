MATCH (d:TripDocument {id: $id})
DETACH DELETE d
