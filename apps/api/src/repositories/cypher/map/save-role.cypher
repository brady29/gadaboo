// The member's role on the trip this activity is in. An idea is in one trip; should one ever be in several, the
// repository takes the best role.
MATCH (:Activity {id: $activityId})-[:FOR]->(t:Trip)<-[m:MEMBER_OF]-(:User {id: $userId})
RETURN t.id AS tripId, m.role AS role
