// The listed link of one of Gadaboo's own sample trips. Its id is fixed, so two servers starting at once make one.
MATCH (t:Trip)-[:HAS_ROUTE]->(r:Route {id: $routeId})
MERGE (s:Share {id: $id})
ON CREATE SET s.slug = $slug, s.routeId = $routeId, s.tripId = t.id, s.createdBy = $userId, s.createdAt = $now,
              s.showNames = false, s.listed = true, s.views = 0, s.copies = 0, s.demo = false
MERGE (s)-[:OF]->(r)
RETURN s.slug AS slug
