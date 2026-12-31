MATCH (i:PackingItem {id: $id})
DETACH DELETE i
