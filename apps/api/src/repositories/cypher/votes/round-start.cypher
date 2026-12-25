// Starts a deadline (or moves it), and everyone starts as not done.
MATCH (t:Trip {id: $tripId})
SET t.voteEndsAt = $endsAt, t.voteStartedBy = $userId
WITH t
MATCH (:User)-[m:MEMBER_OF]->(t)
REMOVE m.votesDoneAt
