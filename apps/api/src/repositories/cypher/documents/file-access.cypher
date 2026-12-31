// Whether a kept file is a document's, and if so whether the caller may open it. No row: an ordinary file.
MATCH (d:TripDocument {fileId: $fileId})-[:FOR]->(t:Trip)
OPTIONAL MATCH (me:User {id: $userId})-[m:MEMBER_OF]->(t)
OPTIONAL MATCH (:User {id: $userId})-[s:CAN_SEE]->(d)
WITH d, count(m) AS member, count(s) AS named
RETURN member > 0 AND (d.visibility = 'everyone' OR d.createdBy = $userId OR named > 0) AS allowed
