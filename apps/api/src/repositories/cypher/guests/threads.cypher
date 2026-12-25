// A guest's agent chats.
MATCH (:User {id: $guestId})-[:ASKED]->(t:AssistantThread)
RETURN t.id AS id, t.tripId AS tripId
