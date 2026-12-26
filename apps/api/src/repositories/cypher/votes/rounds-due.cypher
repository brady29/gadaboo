// Trips whose voting deadline has passed.
MATCH (t:Trip)
WHERE t.voteEndsAt IS NOT NULL AND t.voteEndsAt <= $now
RETURN t.id AS id
