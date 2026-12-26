// Whether the guest had finished voting, their budget limit, and a voting deadline they started. The account's own stay.
MATCH (:User {id: $guestId})-[gm:MEMBER_OF]->(t:Trip)<-[m:MEMBER_OF]-(:User {id: $userId})
SET m.votesDoneAt = coalesce(m.votesDoneAt, gm.votesDoneAt), m.budgetLimitCad = coalesce(m.budgetLimitCad, gm.budgetLimitCad),
    t.voteStartedBy = CASE WHEN t.voteStartedBy = $guestId THEN $userId ELSE t.voteStartedBy END
RETURN count(t) AS n
