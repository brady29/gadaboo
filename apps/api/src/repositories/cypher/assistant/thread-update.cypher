// Replaces a chat's messages, only while they are still the ones that were read ($before): a chat changed or
// deleted meanwhile is left alone. Only something new in it moves it up the list ($touch); its name stays.
MATCH (:User {id: $userId})-[:ASKED]->(t:AssistantThread {id: $id})
// Neo4j reads without locks: writing first locks t, so two writers at once see each other in the check below.
SET t._lock = true
REMOVE t._lock
WITH t
WHERE t.messagesJson = $before
SET t.messagesJson = $messagesJson,
  t.updatedAt = CASE WHEN $touch OR t.updatedAt IS NULL THEN $now ELSE t.updatedAt END,
  t.title = coalesce(t.title, $title)
RETURN t.id AS id
