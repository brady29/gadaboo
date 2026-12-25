// Payment details of the members of one trip named in $ids. The route names only people the caller owes.
MATCH (u:User)-[:MEMBER_OF]->(:Trip {id: $tripId})
WHERE u.id IN $ids AND u.payJson IS NOT NULL
RETURN u.id AS id, u.payJson AS pay
