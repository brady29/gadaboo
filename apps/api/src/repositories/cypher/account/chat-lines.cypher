// The chat's own line about a change the agent made names who asked (services/chat, changeLineNow).
MATCH (u:User {id: $userId})-[:MEMBER_OF]->(t:Trip {id: $tripId})<-[:IN]-(m:Message {kind: 'system'})
WITH m, 'Gadaboo changed the plan for ' + u.name + ': ' AS line
WHERE m.text STARTS WITH line
SET m.text = 'Gadaboo changed the plan: ' + substring(m.text, size(line))
RETURN count(m) AS n
