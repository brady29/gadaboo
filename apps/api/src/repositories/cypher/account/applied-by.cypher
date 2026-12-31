// Who accepted a suggestion in the inbox is kept by name only; theirs goes, and so does a namesake's on the same trip.
MATCH (u:User {id: $userId})-[:MEMBER_OF]->(:Trip {id: $tripId})-[:HAS_INBOX_ITEM]->(i:InboxItem)
WHERE i.appliedBy = u.name
SET i.appliedBy = null
RETURN count(i) AS n
