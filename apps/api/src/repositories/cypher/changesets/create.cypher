// Records one change set: (:User)-[:MADE]->(:ChangeSet)-[:ON]->(:Route). Changes to a city's ideas only have no route.
MATCH (t:Trip {id: $props.tripId})
// Neo4j reads without locks: writing first locks t, so a trip being deleted right now is gone by the next line, and
// nothing is recorded that would be left behind.
SET t._lock = true
REMOVE t._lock
WITH t
MATCH (u:User {id: $actorId})
CREATE (u)-[:MADE]->(c:ChangeSet)
SET c += $props
WITH c
OPTIONAL MATCH (r:Route {id: $routeId})
FOREACH (_ IN CASE WHEN r IS NULL THEN [] ELSE [1] END | CREATE (c)-[:ON]->(r))
RETURN c.id AS id
