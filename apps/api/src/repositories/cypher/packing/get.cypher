// One item the caller may see: a shared one, or their own private one. Anyone else's private item isn't found.
MATCH (i:PackingItem {id: $id})-[:FOR]->(t:Trip)
WHERE i.ownerId IS NULL OR i.ownerId = $userId
OPTIONAL MATCH (:User {id: $userId})-[m:MEMBER_OF]->(t)
RETURN properties(i) AS i, t.id AS tripId, m.role AS role
