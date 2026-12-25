// A guest's votes (ideas, areas, hotels) become the account's; where the account voted too, its own vote stays.
// A must do or a veto comes along as a plain vote when the account already has one that way on the same trip, so
// signing up never gives anyone more of them than a member gets.
MATCH (u:User {id: $userId})
// Neo4j reads without locks: writing first locks the account, as a vote does, so a veto cast right now is counted.
SET u._lock = true
REMOVE u._lock
WITH u
MATCH (g:User {id: $guestId})-[v:VOTED]->(x)
OPTIONAL MATCH (u)-[o:VOTED]->(:Activity)-[:FOR]->(:Trip)<-[:FOR]-(x)
WHERE o.strong = true AND o.value = v.value
WITH v, x, u, count(o) AS taken
MERGE (u)-[nv:VOTED]->(x)
ON CREATE SET nv.value = v.value, nv.at = v.at, nv.strong = CASE WHEN taken = 0 THEN v.strong ELSE null END
DELETE v
RETURN count(*) AS n
