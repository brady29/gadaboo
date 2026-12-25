// Ends a deadline once: whoever asks first gets the row and drafts the days, anyone else at the same moment gets none.
MATCH (t:Trip {id: $tripId})
// Neo4j reads without locks: writing first locks t, so two at once see each other in the check below.
SET t._lock = true
REMOVE t._lock
WITH t
WHERE t.voteEndsAt = $endsAt
REMOVE t.voteEndsAt
SET t.votePlannedAt = $now
RETURN t.id AS id
