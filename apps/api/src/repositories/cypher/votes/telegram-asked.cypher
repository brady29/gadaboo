MATCH (c:TelegramChat {chatId: $chatId})
RETURN c.askedIdeas AS asked
