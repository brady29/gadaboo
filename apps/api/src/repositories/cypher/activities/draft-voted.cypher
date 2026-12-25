// The day draft's ideas in the route's cities that members voted on or the route plans, with who voted what. For the
// server's own arithmetic: names and directions never leave it. Votes of people who left the trip don't count.
MATCH (r:Route {id: $routeId})-[:HAS_STOP]->(:Stop)-[:AT]->(c:City)
WITH DISTINCT r, c
MATCH (a:Activity)-[:IN]->(c), (a)-[:FOR]->(t:Trip {id: $tripId})
WHERE coalesce(a.hidden, false) = false
OPTIONAL MATCH (r)-[:HAS_STOP]->(:Stop)-[p:PLANS]->(a)
WITH a, c, t, count(p) AS plans
OPTIONAL MATCH (u:User)-[v:VOTED]->(a)
WITH a, c, t, plans, u, v
OPTIONAL MATCH (u)-[m:MEMBER_OF]->(t)
WITH a, c, plans, collect(CASE WHEN m IS NULL THEN null ELSE {userId: u.id, value: v.value, strong: v.strong} END) AS votes
WHERE plans > 0 OR size(votes) > 0
OPTIONAL MATCH (a)-[:TAGGED]->(tg:Tag)
RETURN a {.id, .title, .when, .lat, .lon, .category, .openingHours, .durationMin, .bestTime, .indoor, .score} AS activity,
       c.code AS cityCode, votes, collect(tg.name) AS tags
