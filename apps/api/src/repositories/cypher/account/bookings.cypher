// Bookings made in Gadaboo belong to the group's plan: when the person who made one deletes their account, it is
// passed to someone still on the trip.
MATCH (u:User {id: $userId})-[r:BOOKED]->(b:Booking)-[:FOR]->(:Trip {id: $tripId})
MATCH (o:User {id: $toId})
CREATE (o)-[:BOOKED]->(b)
DELETE r
RETURN count(b) AS n
