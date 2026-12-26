// The account that took this trip over from a guest who signed up, if that is how it changed hands.
MATCH (t:Trip {id: $tripId})
WHERE t.claimedFrom = $guestId
RETURN t.claimedBy AS userId
