// Moves the mark on a trip whose first route is being laid out, only if it is still the one the caller knows: to
// another time (the caller takes the work over) or to null (it is done). Returns nothing when someone else moved it.
MATCH (t:Trip {id: $tripId})
// Neo4j reads without locks: writing first locks t, so two writers at once see each other in the check below.
SET t._lock = true
REMOVE t._lock
WITH *
WHERE t.draftingAt = $was
SET t.draftingAt = $next
RETURN t.id AS id
