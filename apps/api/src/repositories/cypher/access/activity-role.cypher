// The trip an idea is in, and the caller's role on it. An idea is in one trip. Should one ever be in several, the
// answer must not hang on which trip the database lists first (FalkorDB and Neo4j disagree): the caller's own trips
// come before the rest, the best role first, then the lowest trip id.
MATCH (:Activity {id: $activityId})-[:FOR]->(t:Trip)
OPTIONAL MATCH (:User {id: $userId})-[m:MEMBER_OF]->(t)
WITH t.id AS tripId, m.role AS role
RETURN tripId, role
ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 WHEN 'viewer' THEN 2 ELSE 3 END, tripId
LIMIT 1
