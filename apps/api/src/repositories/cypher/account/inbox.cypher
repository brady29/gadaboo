// What they sent to a trip that stays keeps what was in it, without their address, linked Instagram handle or name.
MATCH (u:User {id: $userId})-[:MEMBER_OF]->(t:Trip {id: $tripId})
OPTIONAL MATCH (a:InstagramUser)-[:LINKED_BY]->(u)
WITH u, t, collect('@' + a.username) AS handles
MATCH (t)-[:HAS_INBOX_MESSAGE|HAS_INBOX_ITEM]->(m)
WHERE ($email IS NOT NULL AND toLower(m.sender) = toLower($email)) OR m.sender IN handles OR (m.sender IS NULL AND m.senderName = u.name)
SET m.sender = null, m.senderName = null
RETURN count(m) AS n
