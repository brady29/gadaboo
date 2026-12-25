// Towns the guest added to the map.
MATCH (c:City {addedBy: $guestId})
SET c.addedBy = $userId
RETURN count(c) AS n
