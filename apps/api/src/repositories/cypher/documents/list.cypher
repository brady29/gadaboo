// Only the documents the caller may see: everyone's, the ones they added, and the ones they were named on. The names
// on a document go only to whoever added it.
MATCH (me:User {id: $userId})-[:MEMBER_OF]->(t:Trip {id: $tripId})<-[:FOR]-(d:TripDocument)
OPTIONAL MATCH (me)-[mine:CAN_SEE]->(d)
WITH d, count(mine) AS named
WHERE d.visibility = 'everyone' OR d.createdBy = $userId OR named > 0
OPTIONAL MATCH (by:User {id: d.createdBy})
OPTIONAL MATCH (v:User)-[:CAN_SEE]->(d)
WITH d, by, collect(v.id) AS viewers
RETURN properties(d) AS d, by.name AS addedByName, CASE WHEN d.createdBy = $userId THEN viewers ELSE [] END AS viewers
ORDER BY d.createdAt DESC
