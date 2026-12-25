// Change sets the guest undid.
MATCH (c:ChangeSet {undoneBy: $guestId})
SET c.undoneBy = $userId
RETURN count(c) AS n
