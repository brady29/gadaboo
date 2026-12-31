// Names members of the trip as people who may see the document; anyone else in the list is ignored.
MATCH (d:TripDocument {id: $id})-[:FOR]->(t:Trip)
MATCH (v:User)-[:MEMBER_OF]->(t)
WHERE v.id IN $viewers
MERGE (v)-[s:CAN_SEE]->(d)
SET s.userId = v.id
RETURN count(s) AS n
