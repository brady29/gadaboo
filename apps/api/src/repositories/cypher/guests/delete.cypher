// Deletes a guest account with its agent threads, browsers, calendar links and held mail. Trips are deleted (or kept)
// before this.
MATCH (g:User {id: $guestId})
WHERE g.guest = true
OPTIONAL MATCH (g)-[:ASKED|PUSH_TO|HAS_FEED|HOLDS]->(x)
WITH g, collect(DISTINCT x) AS own
FOREACH (n IN own | DETACH DELETE n)
DETACH DELETE g
RETURN 1 AS ok
