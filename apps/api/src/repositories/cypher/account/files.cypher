// The files someone added to trips that stay (their chat photos), except documents they shared with everyone, which are
// the group's. Their private documents are gone by now (documents/leave).
MATCH (f:Upload {createdBy: $userId})
OPTIONAL MATCH (d:TripDocument {fileId: f.id})
WITH f, count(d) AS documents
WHERE documents = 0
RETURN f.id AS id
