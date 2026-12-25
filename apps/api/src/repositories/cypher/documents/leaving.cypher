// The files of the documents someone kept from the group on a trip: what goes when they leave (documents/leave).
MATCH (d:TripDocument {createdBy: $userId})-[:FOR]->(:Trip {id: $tripId})
WHERE d.visibility <> 'everyone'
RETURN d.fileId AS fileId
