MATCH (n:HandyNote {id: $id})
DETACH DELETE n
