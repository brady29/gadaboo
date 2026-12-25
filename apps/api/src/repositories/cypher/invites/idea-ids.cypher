// Which of these ideas belong to the trip (votes sent from the invite page).
MATCH (a:Activity)-[:FOR]->(:Trip {id: $tripId})
WHERE a.id IN $ids
RETURN a.id AS id
