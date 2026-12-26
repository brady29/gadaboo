// The first step of changing a route's day draft. The steps are separate statements, so only one writer at a time holds
// the route ($token, until $until in case it never finishes), and with $version only when nothing changed since it was
// read. The version moves on in draft-end, so whatever was read half way through can't be written on top of.
MATCH (r:Route {id: $routeId})
// Neo4j reads without locks: writing first locks r, so two writers at once see each other in the check below.
SET r._lock = true
REMOVE r._lock
WITH r
WHERE ($version IS NULL OR r.version = $version) AND coalesce(r.draftUntil, '') < $now
SET r.draftUntil = $until, r.draftBy = $token
RETURN r.version AS version
