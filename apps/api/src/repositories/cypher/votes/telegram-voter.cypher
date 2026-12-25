// The member a Telegram account belongs to, if they are on this trip: a private chat's id is the account's own id, so
// whoever linked their private chat to Gadaboo is known by it.
MATCH (c:TelegramChat {chatId: $telegramId})-[:LINKED_BY]->(u:User)-[:MEMBER_OF]->(:Trip {id: $tripId})
WHERE c.kind = 'private'
RETURN u.id AS id
LIMIT 1
