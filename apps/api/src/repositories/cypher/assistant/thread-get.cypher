// One of a member's chats with the agent on one trip.
MATCH (t:AssistantThread {id: $id})
RETURN t {.id, .tripId, .title, .messagesJson, .updatedAt} AS thread
