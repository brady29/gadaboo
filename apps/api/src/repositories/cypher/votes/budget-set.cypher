// A member's private limit. It is read back only to its owner, and counted into the group's number.
MATCH (:User {id: $userId})-[m:MEMBER_OF]->(:Trip {id: $tripId})
SET m.budgetLimitCad = $amount
