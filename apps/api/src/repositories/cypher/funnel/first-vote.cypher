// A row the first time someone votes on a trip that isn't theirs (so a friend who was invited). Only a yes is kept on
// their account, so a second vote isn't counted: no day, trip or idea. Writing first locks the user (Neo4j reads
// without locks).
MATCH (u:User {id: $userId})
SET u._lock = true
REMOVE u._lock
WITH u
WHERE u.friendVoted IS NULL
MATCH (u)-[m:MEMBER_OF]->(:Trip)<-[:FOR]-(:Activity {id: $activityId})
WHERE m.role <> 'owner'
WITH DISTINCT u
SET u.friendVoted = true
RETURN u.friendVoted AS first
