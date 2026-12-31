// A voting deadline they started carries on, with nobody's name on it.
MATCH (t:Trip {voteStartedBy: $userId})
SET t.voteStartedBy = null
RETURN count(t) AS n
