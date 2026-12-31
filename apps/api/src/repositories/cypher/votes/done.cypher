MATCH (:User {id: $userId})-[m:MEMBER_OF]->(t:Trip {id: $tripId})
// Locks t, which ending the deadline does too: it sees this answer, or this waits for it.
SET t._lock = true
REMOVE t._lock
SET m.votesDoneAt = $doneAt
