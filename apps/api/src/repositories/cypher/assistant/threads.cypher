// A member's chats on one trip that hold something, the latest first.
MATCH (:User {id: $userId})-[:ASKED]->(t:AssistantThread)
WHERE t.tripId = $tripId AND t.messagesJson <> '[]'
RETURN t {.id, .tripId, .title, .messagesJson, .updatedAt} AS thread
ORDER BY t.updatedAt DESC
