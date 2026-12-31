// Splitting a place two trips held, last step: the place is no longer in this trip, which has its own copy by now
// (or, for a place that was deleted, nothing: a delete used to reach both trips).
MATCH (:Activity {id: $fromId})-[held:FOR]->(:Trip {id: $tripId})
DELETE held
