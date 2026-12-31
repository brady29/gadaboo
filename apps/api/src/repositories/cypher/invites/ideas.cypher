// A few of the trip's ideas for someone holding its invite link: the group's own and the best known, with photos first.
// No votes and nobody's name.
MATCH (:Invite {token: $token})-[:TO]->(t:Trip)
MATCH (a:Activity)-[:FOR]->(t), (a)-[:IN]->(c:City)
WHERE coalesce(a.hidden, false) = false AND coalesce(a.listed, true) = true
MATCH (t)-[:HAS_ROUTE]->(r:Route)-[:HAS_STOP]->(:Stop)-[:AT]->(c)
WHERE r.isCurrent = true
WITH DISTINCT a, c
OPTIONAL MATCH (:User)-[v:VOTED]->(a)
WITH a, c, count(v) AS voters
RETURN a.id AS id, a.title AS title, a.category AS category, a.summary AS summary, a.cover AS cover, c.name AS cityName
ORDER BY CASE WHEN a.cover IS NULL THEN 1 ELSE 0 END, voters DESC, coalesce(a.score, 0) DESC, a.id
LIMIT 12
