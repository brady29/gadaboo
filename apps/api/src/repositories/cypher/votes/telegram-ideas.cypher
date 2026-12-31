// The next ideas to put to a group chat: on the current route, the fewest votes first, the group's own before the
// catalogue's. Leaves out any already asked about in this chat ($asked).
MATCH (t:Trip {id: $tripId})-[:HAS_ROUTE]->(r:Route)-[:HAS_STOP]->(:Stop)-[:AT]->(c:City)
WHERE r.isCurrent = true
WITH DISTINCT t, c
MATCH (a:Activity)-[:IN]->(c), (a)-[:FOR]->(t)
WHERE coalesce(a.hidden, false) = false AND coalesce(a.listed, true) = true AND NOT a.id IN $asked
OPTIONAL MATCH (:User)-[v:VOTED]->(a)
WITH a, c, count(v) AS voters
RETURN a.id AS id, a.title AS title, a.summary AS summary, c.name AS cityName
ORDER BY CASE WHEN coalesce(a.catalogue, false) THEN 1 ELSE 0 END, voters, coalesce(a.score, 0) DESC, a.id
LIMIT 5
