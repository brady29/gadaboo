// Ends a deadline once: whoever asks first gets the row and drafts the days, anyone else at the same moment gets none.
// Before its time ($early) only while every member ($demoId aside) still says they are done.
MATCH (t:Trip {id: $tripId})
// Neo4j reads without locks: writing first locks t, so two at once see each other in the check below.
SET t._lock = true
REMOVE t._lock
WITH t
WHERE t.voteEndsAt = $endsAt
OPTIONAL MATCH (u:User)-[m:MEMBER_OF]->(t)
WHERE m.votesDoneAt IS NULL AND u.id <> $demoId
WITH t, count(m) AS waiting
WHERE $early = false OR waiting = 0
REMOVE t.voteEndsAt
SET t.votePlannedAt = $now
RETURN t.id AS id
