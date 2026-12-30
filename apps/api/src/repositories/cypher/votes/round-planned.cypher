// The votes were turned into days: set once the draft is on the route.
MATCH (t:Trip {id: $tripId})
SET t.votePlannedAt = $now
