// The trip's voting deadline, if one is running, and when one last turned the votes into days.
MATCH (t:Trip {id: $tripId})
OPTIONAL MATCH (u:User {id: t.voteStartedBy})
RETURN t.name AS tripName, t.voteEndsAt AS endsAt, t.votePlannedAt AS plannedAt, t.voteStartedBy AS startedBy, u.name AS startedByName, t.setupAnswers AS setupAnswers
