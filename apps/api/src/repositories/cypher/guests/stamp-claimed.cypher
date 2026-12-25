// Notes on a guest's trips who they went to, so a plan still being written for the guest can go on as that account.
MATCH (t:Trip)
WHERE t.id IN $tripIds
SET t.claimedFrom = $guestId, t.claimedBy = $userId
RETURN count(t) AS n
