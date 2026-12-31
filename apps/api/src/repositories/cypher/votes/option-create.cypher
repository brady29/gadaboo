// A new option in one of the trip's polls, unless the poll is full or already has it.
MATCH (t:Trip {id: $tripId})
// Neo4j reads without locks: writing first locks t, so two at once see each other in the count below.
SET t._lock = true
REMOVE t._lock
WITH t
OPTIONAL MATCH (o:GroupOption)-[:FOR]->(t)
WHERE o.poll = $poll
WITH t, count(o) AS n, sum(CASE WHEN o.key = $key THEN 1 ELSE 0 END) AS same
WHERE n < $max AND same = 0
CREATE (x:GroupOption {id: $id, poll: $poll, key: $key, createdBy: $userId, createdAt: $now})-[:FOR]->(t)
SET x.dateFrom = $from, x.dateTo = $to, x.cityCode = $cityCode
RETURN x.id AS id
