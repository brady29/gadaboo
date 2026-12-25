// Starts a chat with its first messages (from a question, or from an AI app). Only while nothing is in it yet.
MATCH (u:User {id: $userId})
MERGE (t:AssistantThread {id: $id})
  ON CREATE SET t.tripId = $tripId, t.dayCount = 0
MERGE (u)-[:ASKED]->(t)
// Neo4j reads without locks: writing first locks t, so two writers at once see each other in the check below.
SET t._lock = true
REMOVE t._lock
WITH t
WHERE coalesce(t.messagesJson, '[]') = '[]'
SET t.messagesJson = $messagesJson, t.updatedAt = $now, t.title = coalesce(t.title, $title)
RETURN t.id AS id
