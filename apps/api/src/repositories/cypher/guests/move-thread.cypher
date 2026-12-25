// One agent chat moves to the account under the account's id for it, with the files sent in it.
MATCH (g:User {id: $guestId})-[a:ASKED]->(t:AssistantThread {id: $oldId})
MATCH (u:User {id: $userId})
SET t.id = $newId
CREATE (u)-[:ASKED]->(t)
DELETE a
WITH t
OPTIONAL MATCH (f:Upload {chatId: $oldId})
WITH t, collect(f) AS files
FOREACH (f IN files | SET f.chatId = $newId)
RETURN t.id AS id
