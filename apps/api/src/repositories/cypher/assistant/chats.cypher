// A member's chats on every trip they are on, the latest first. One without a name brings its messages, to be named from.
MATCH (u:User {id: $userId})-[:ASKED]->(t:AssistantThread)
WHERE t.messagesJson <> '[]'
MATCH (u)-[:MEMBER_OF]->(trip:Trip)
WHERE trip.id = t.tripId
RETURN t.id AS id, t.tripId AS tripId, t.title AS title, t.updatedAt AS updatedAt,
  CASE WHEN t.title IS NULL THEN t.messagesJson ELSE null END AS messagesJson
ORDER BY t.updatedAt DESC
