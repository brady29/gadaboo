// What the guest had to themselves: bookings, reports on guides, calendar links, held mail and the chats they linked.
// There is nothing to merge: where the account has some of its own, it has both (two calendar links both keep working).
MATCH (g:User {id: $guestId})
// Neo4j reads without locks: writing first locks the guest, so a claim sent twice at once moves each only once.
SET g._lock = true
REMOVE g._lock
WITH g
MATCH (u:User {id: $userId})
OPTIONAL MATCH (g)-[r:BOOKED]->(x)
WITH g, u, collect(r) AS olds, collect(x) AS booked
FOREACH (r IN olds | DELETE r)
FOREACH (x IN booked | CREATE (u)-[:BOOKED]->(x))
WITH g, u, size(booked) AS n
OPTIONAL MATCH (g)-[r:REPORTED]->(x)
WITH g, u, n, collect(r) AS olds, collect(x) AS reports
FOREACH (r IN olds | DELETE r)
FOREACH (x IN reports | CREATE (u)-[:REPORTED]->(x))
WITH g, u, n + size(reports) AS n
OPTIONAL MATCH (g)-[r:HAS_FEED]->(x)
WITH g, u, n, collect(r) AS olds, collect(x) AS feeds
FOREACH (r IN olds | DELETE r)
FOREACH (x IN feeds | CREATE (u)-[:HAS_FEED]->(x))
WITH g, u, n + size(feeds) AS n
OPTIONAL MATCH (g)-[r:HOLDS]->(x)
WITH g, u, n, collect(r) AS olds, collect(x) AS held
FOREACH (r IN olds | DELETE r)
FOREACH (x IN held | CREATE (u)-[:HOLDS]->(x))
WITH g, u, n + size(held) AS n
OPTIONAL MATCH (x)-[r:LINKED_BY]->(g)
WITH u, n, collect(r) AS olds, collect(x) AS chats
FOREACH (r IN olds | DELETE r)
FOREACH (x IN chats | CREATE (x)-[:LINKED_BY]->(u))
RETURN n + size(chats) AS n
