MATCH (:User {id: $userId})-[:ASKED]->(t:AssistantThread {id: $id})
WHERE t.messagesJson <> '[]'
SET t.title = $title
RETURN t.id AS id, t.tripId AS tripId, t.title AS title, t.updatedAt AS updatedAt
