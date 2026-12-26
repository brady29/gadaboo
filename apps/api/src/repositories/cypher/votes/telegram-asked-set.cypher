MATCH (c:TelegramChat {chatId: $chatId})
SET c.askedIdeas = $asked
