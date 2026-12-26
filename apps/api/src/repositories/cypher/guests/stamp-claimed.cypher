// Notes on a guest's trips who they went to, so a plan still being written for the guest can go on as that account.
// Only on a trip with a plan being written: guests/clear-claimed removes the note when the plan ends, and nothing else
// may mention a guest who signed up (repositories/ownership.ts).
MATCH (t:Trip)
WHERE t.id IN $tripIds
// Neo4j reads without locks: writing first locks t, so a plan ending at the same moment is seen in the check below.
SET t._lock = true
REMOVE t._lock
WITH *
WHERE t.setupState = 'running'
SET t.claimedFrom = $guestId, t.claimedBy = $userId
RETURN count(t) AS n
