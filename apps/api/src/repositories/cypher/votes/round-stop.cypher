MATCH (t:Trip {id: $tripId})
REMOVE t.voteEndsAt, t.voteStartedBy
