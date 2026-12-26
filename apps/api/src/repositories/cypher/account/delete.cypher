// Deletes an account and everything only they had: comments, chat messages, guides, agent threads, calendar links,
// browsers, held mail, linked chats, votes, watches and saved places. Trips are dealt with before this. What stays is a
// hash of the id and the time, so that tokens made before now can't bring the account back.
MERGE (gone:DeletedAccount {id: $hash})
SET gone.at = $at
WITH gone
MATCH (u:User {id: $userId})
OPTIONAL MATCH (u)-[:WROTE|ASKED|HAS_FEED|PUSH_TO|HOLDS]->(x)
WITH u, collect(DISTINCT x) AS own
OPTIONAL MATCH (u)-[:WROTE]->(:Guide)<-[:ON]-(report:GuideReport)
WITH u, own, collect(DISTINCT report) AS reports
OPTIONAL MATCH (c)-[:LINKED_BY]->(u)
WITH u, own, reports, collect(DISTINCT c) AS chats
FOREACH (n IN reports | DETACH DELETE n)
FOREACH (n IN own | DETACH DELETE n)
FOREACH (n IN chats | DETACH DELETE n)
DETACH DELETE u
RETURN 1 AS ok
