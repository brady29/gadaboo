// Deletes an account and everything only they had: comments, chat messages, guides, agent threads, calendar links,
// browsers, held mail, linked chats, votes, watches and saved places. Trips are dealt with before this.
MATCH (u:User {id: $userId})
OPTIONAL MATCH (u)-[:WROTE|ASKED|HAS_FEED|PUSH_TO|HOLDS]->(x)
WITH u, collect(DISTINCT x) AS own
OPTIONAL MATCH (c)-[:LINKED_BY]->(u)
WITH u, own, collect(DISTINCT c) AS chats
FOREACH (n IN own | DETACH DELETE n)
FOREACH (n IN chats | DETACH DELETE n)
DETACH DELETE u
RETURN 1 AS ok
