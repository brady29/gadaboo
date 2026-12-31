// Splitting a place two trips held: this trip's bookings of it are for the trip's copy.
MATCH (b:Booking {activityId: $fromId})-[:FOR]->(:Trip {id: $tripId})
SET b.activityId = $toId
