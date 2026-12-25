// Emails they sent to a trip that stays keep what was in them, without the address or name.
MATCH (:User {id: $userId})-[:MEMBER_OF]->(:Trip {id: $tripId})-[:HAS_INBOX_MESSAGE|HAS_INBOX_ITEM]->(m)
WHERE $email IS NOT NULL AND toLower(m.sender) CONTAINS toLower($email)
SET m.sender = null, m.senderName = null
RETURN count(m) AS n
