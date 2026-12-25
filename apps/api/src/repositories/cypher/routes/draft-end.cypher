// The last step of changing a route's day draft: lets the next writer in, and moves the version on.
MATCH (r:Route {id: $routeId})
// Neo4j reads without locks: writing first locks r, so two writers at once see each other in the check below.
SET r._lock = true
REMOVE r._lock
WITH r
WHERE r.draftBy = $token
SET r.version = r.version + 1
REMOVE r.draftUntil, r.draftBy
RETURN r.version AS version
