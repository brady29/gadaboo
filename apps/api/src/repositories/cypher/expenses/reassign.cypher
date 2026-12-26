// Rewrite who paid and the shares when a person in the ledger becomes another. Only while the expense is as it was read:
// the shares were worked out from its amount then.
MATCH (e:Expense {id: $id})
// Neo4j reads without locks: writing first locks e, so an edit at the same moment is seen in the check below.
SET e._lock = true
REMOVE e._lock
WITH *
WHERE e.version = $version
SET e.paidBy = $paidBy, e.shares = $shares, e.split = $split, e.version = e.version + 1, e.updatedAt = $now
RETURN e.id AS id
