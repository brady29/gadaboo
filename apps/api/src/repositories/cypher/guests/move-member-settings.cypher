// What the guest chose for themselves on each trip (reminders by email). What the account chose on the same trip stays.
MATCH (:User {id: $guestId})-[gm:MEMBER_OF]->(t:Trip)<-[m:MEMBER_OF]-(:User {id: $userId})
SET m.digestEmail = coalesce(m.digestEmail, gm.digestEmail)
RETURN count(t) AS n
