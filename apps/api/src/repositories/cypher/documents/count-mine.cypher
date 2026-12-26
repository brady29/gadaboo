// How many documents someone keeps, over all their trips.
MATCH (d:TripDocument {createdBy: $userId})
RETURN count(d) AS n
