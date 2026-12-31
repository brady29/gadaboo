MATCH (d:TripDocument)-[:FOR]->(:Trip {id: $tripId})
RETURN count(d) AS n
