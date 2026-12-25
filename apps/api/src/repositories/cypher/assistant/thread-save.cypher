// Replaces a chat's messages, creating the chat on its first question (or when an AI app writes to it).
// Only something new in it moves it up the list ($touch); the first name it is given stays.
MATCH (u:User {id: $userId})
MERGE (t:AssistantThread {id: $id})
  ON CREATE SET t.tripId = $tripId, t.dayCount = 0
MERGE (u)-[:ASKED]->(t)
SET t.messagesJson = $messagesJson,
  t.updatedAt = CASE WHEN $touch OR t.updatedAt IS NULL THEN $now ELSE t.updatedAt END,
  t.title = coalesce(t.title, $title)
RETURN t.id AS id
