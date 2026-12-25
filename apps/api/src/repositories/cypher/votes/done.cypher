MATCH (:User {id: $userId})-[m:MEMBER_OF]->(:Trip {id: $tripId})
SET m.votesDoneAt = $doneAt
