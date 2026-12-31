// The trip an idea is in, and the caller's role on it. An idea is in one trip. A copy of a shared route used to link
// its places into a second trip; until such a place is split (services/shares/split.ts), it belongs to the trip that
// was made first, the one that keeps it, and only that trip's members get in. So the answer never hangs on which
// trip the database lists first (FalkorDB and Neo4j disagree), and nothing one group does reaches the other.
MATCH (:Activity {id: $activityId})-[:FOR]->(t:Trip)
OPTIONAL MATCH (:User {id: $userId})-[m:MEMBER_OF]->(t)
WITH t.id AS tripId, m.role AS role, coalesce(t.createdAt, '') AS madeAt
RETURN tripId, role
ORDER BY madeAt, tripId
LIMIT 1
