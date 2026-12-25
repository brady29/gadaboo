// Share links the guest made.
MATCH (s:Share {createdBy: $guestId})
SET s.createdBy = $userId
RETURN count(s) AS n
