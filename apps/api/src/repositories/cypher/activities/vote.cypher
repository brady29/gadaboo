// A vote. $strong true makes it a must do ($value 1) or a veto ($value -1), false a plain vote, and null leaves it as it
// was when the vote stays the same way. Of the strong ones each member has only $limit: must dos
// count per city, the veto for the whole trip. No row back means they have used them all, and nothing is written.
MATCH (u:User {id: $userId}), (a:Activity {id: $activityId})-[:FOR]->(t:Trip {id: $tripId}), (a)-[:IN]->(c:City)
// Neo4j reads without locks: writing first locks u, so two votes of theirs at once see each other in the count below.
SET u._lock = true
REMOVE u._lock
WITH u, a, t, c
OPTIONAL MATCH (u)-[o:VOTED]->(other:Activity)-[:FOR]->(t)
WHERE o.strong = true AND o.value = $value AND other.id <> a.id
OPTIONAL MATCH (other)-[:IN]->(oc:City)
WITH u, a, c, collect(DISTINCT {id: other.id, code: oc.code}) AS others
WITH u, a, size([x IN others WHERE x.id IS NOT NULL AND ($value < 0 OR x.code = c.code)]) AS used
WHERE coalesce($strong, false) = false OR used < $limit
MERGE (u)-[v:VOTED]->(a)
SET v.strong = CASE WHEN $strong = true OR ($strong IS NULL AND v.value = $value AND v.strong = true) THEN true ELSE null END
SET v.value = $value, v.at = $now
RETURN a.id AS id
