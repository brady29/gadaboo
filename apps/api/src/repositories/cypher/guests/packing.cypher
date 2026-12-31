MATCH (i:PackingItem)
WHERE i.ownerId = $guestId OR i.bringer = $guestId
SET i.ownerId = CASE WHEN i.ownerId = $guestId THEN $userId ELSE i.ownerId END,
    i.bringer = CASE WHEN i.bringer = $guestId THEN $userId ELSE i.bringer END
RETURN count(i) AS n
