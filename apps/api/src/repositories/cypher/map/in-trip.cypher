// Whether an activity is one of this trip's own ideas (each trip has its own; none is shared).
MATCH (a:Activity {id: $activityId})-[:FOR]->(:Trip {id: $tripId})
RETURN a.id AS id
