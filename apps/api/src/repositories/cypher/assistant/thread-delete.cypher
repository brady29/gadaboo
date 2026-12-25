MATCH (:User {id: $userId})-[:ASKED]->(t:AssistantThread {id: $id})
WHERE t.messagesJson <> '[]'
WITH t, t.id AS id
DETACH DELETE t
RETURN id
