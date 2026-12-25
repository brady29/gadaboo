// Changes they made on trips that stay: what changed is the group's, who made it is no longer anyone.
MATCH (c:ChangeSet {actorId: $userId})
SET c.actorId = 'deleted'
RETURN count(c) AS n
