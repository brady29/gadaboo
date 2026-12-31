// Every member's private limit, for working out the group's number on the server. Never returned as it is.
MATCH (u:User)-[m:MEMBER_OF]->(:Trip {id: $tripId})
RETURN u.id AS id, m.budgetLimitCad AS amount
