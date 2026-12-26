// Well-known places in one city that nobody has voted on, best first: what the day draft may fill gaps with.
// $food true = only places to eat, false = everything else.
MATCH (a:Activity)-[:IN]->(:City {code: $cityCode}), (a)-[:FOR]->(:Trip {id: $tripId})
WHERE a.catalogue = true AND coalesce(a.hidden, false) = false AND coalesce(a.listed, true) = true
  AND a.lat IS NOT NULL AND (coalesce(a.category, '') IN ['restaurant', 'street_food', 'cafe']) = $food
OPTIONAL MATCH (:User)-[v:VOTED]->(a)
WITH a, count(v) AS voters
WHERE voters = 0
OPTIONAL MATCH (:Route {id: $routeId})-[:HAS_STOP]->(:Stop)-[p:PLANS]->(a)
WITH a, count(p) AS plans
WHERE plans = 0
RETURN a {.id, .title, .when, .lat, .lon, .category, .openingHours, .durationMin, .bestTime, .indoor, .score} AS activity
ORDER BY coalesce(a.score, 0) DESC, a.id
LIMIT 60
