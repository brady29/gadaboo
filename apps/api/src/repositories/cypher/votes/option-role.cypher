// An option, its trip, and the caller's role there.
MATCH (o:GroupOption {id: $id})-[:FOR]->(t:Trip)
OPTIONAL MATCH (:User {id: $userId})-[m:MEMBER_OF]->(t)
RETURN t.id AS tripId, m.role AS role, o.poll AS poll, o.dateFrom AS dateFrom, o.dateTo AS dateTo, o.cityCode AS cityCode
