// A guest's poll answers become the account's; where the account answered too, its own answer stays.
MATCH (g:User {id: $guestId})-[a:ANSWERED]->(o:GroupOption)
MATCH (u:User {id: $userId})
MERGE (u)-[n:ANSWERED]->(o)
ON CREATE SET n.answer = a.answer, n.at = a.at
DELETE a
RETURN count(*) AS n
