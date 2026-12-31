// One document with the caller's role, only when they are on the trip and may see it.
MATCH (me:User {id: $userId})-[m:MEMBER_OF]->(t:Trip)<-[:FOR]-(d:TripDocument {id: $id})
OPTIONAL MATCH (me)-[mine:CAN_SEE]->(d)
WITH d, t, m, count(mine) AS named
WHERE d.visibility = 'everyone' OR d.createdBy = $userId OR named > 0
OPTIONAL MATCH (by:User {id: d.createdBy})
OPTIONAL MATCH (v:User)-[:CAN_SEE]->(d)
WITH d, t, m, by, collect(v.id) AS viewers
RETURN properties(d) AS d, t.id AS tripId, m.role AS role, by.name AS addedByName, CASE WHEN d.createdBy = $userId THEN viewers ELSE [] END AS viewers
