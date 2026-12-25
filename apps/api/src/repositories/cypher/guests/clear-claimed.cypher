// Takes the note of who a guest's trip went to off it, once the plan that needed it has ended.
MATCH (t:Trip {id: $tripId})
WHERE t.claimedFrom = $guestId
REMOVE t.claimedFrom, t.claimedBy
RETURN count(t) AS n
