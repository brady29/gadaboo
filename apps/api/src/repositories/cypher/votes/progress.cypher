// How far each member has got: how many of the trip's ideas they voted on (never which way), and whether they said done.
MATCH (u:User)-[m:MEMBER_OF]->(t:Trip {id: $tripId})
OPTIONAL MATCH (u)-[v:VOTED]->(:Activity)-[:FOR]->(t)
RETURN u.id AS id, count(v) AS votes, m.votesDoneAt AS doneAt
