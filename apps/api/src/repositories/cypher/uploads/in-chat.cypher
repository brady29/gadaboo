// The files a member sent in one private chat with the agent.
MATCH (f:Upload {chatId: $chatId})
RETURN f.id AS id
