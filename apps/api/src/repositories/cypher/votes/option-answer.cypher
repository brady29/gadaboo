MATCH (u:User {id: $userId}), (o:GroupOption {id: $id})
MERGE (u)-[r:ANSWERED]->(o)
SET r.answer = $answer, r.at = $now
