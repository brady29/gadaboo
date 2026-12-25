// Someone left the trip: they can no longer see anything, and the documents they kept from the group go with them.
// What they added for everyone (a booking confirmation) stays. Returns the files to remove.
MATCH (d:TripDocument)-[:FOR]->(:Trip {id: $tripId})
OPTIONAL MATCH (:User {id: $userId})-[s:CAN_SEE]->(d)
DELETE s
WITH DISTINCT d
WHERE d.createdBy = $userId AND d.visibility <> 'everyone'
WITH d, d.fileId AS fileId
DETACH DELETE d
RETURN fileId
