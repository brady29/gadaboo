// Ideas members said yes to in cities the route doesn't stop in, for "why didn't it make it".
MATCH (a:Activity)-[:FOR]->(t:Trip {id: $tripId}), (a)-[:IN]->(c:City)
WHERE coalesce(a.hidden, false) = false AND NOT c.code IN $cityCodes
MATCH (u:User)-[v:VOTED]->(a), (u)-[:MEMBER_OF]->(t)
WITH a, c, sum(CASE WHEN v.value > 0 THEN 1 ELSE 0 END) AS ups
WHERE ups > 0
RETURN a.id AS id, a.title AS title, c.name AS cityName, ups
ORDER BY ups DESC, a.title
LIMIT 30
