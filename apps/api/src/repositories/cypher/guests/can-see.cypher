// Documents the guest was named on.
MATCH (:User {id: $guestId})-[r:CAN_SEE]->(d:TripDocument)
MATCH (u:User {id: $userId})
MERGE (u)-[s:CAN_SEE]->(d)
SET s.userId = $userId
DELETE r
RETURN count(*) AS n
