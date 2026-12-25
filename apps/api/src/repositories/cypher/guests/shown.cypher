// Suggestions the guest was shown, so the online metrics follow the person. The id holds theirs too
// (recommend/shown-add). One the account was shown as well is kept once, as the account's, with the times added up.
MATCH (s:SuggestionShown {userId: $guestId})
WITH s, $userId + '|' + s.stopId + '|' + s.activityId AS id
OPTIONAL MATCH (mine:SuggestionShown {id: id})
FOREACH (_ IN CASE WHEN mine IS NULL THEN [1] ELSE [] END | SET s.id = id, s.userId = $userId)
FOREACH (_ IN CASE WHEN mine IS NULL THEN [] ELSE [1] END | SET mine.times = coalesce(mine.times, 1) + coalesce(s.times, 1) DELETE s)
RETURN count(*) AS n
