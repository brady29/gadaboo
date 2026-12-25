// To-dos given to or ticked by the guest. doneBy is a JSON list of ids; where both had ticked it, the account is in it once.
MATCH (t:Todo)
WHERE t.assignee = $guestId OR t.completedBy = $guestId OR t.doneBy CONTAINS $guestQuoted
SET t.assignee = CASE WHEN t.assignee = $guestId THEN $userId ELSE t.assignee END,
    t.completedBy = CASE WHEN t.completedBy = $guestId THEN $userId ELSE t.completedBy END,
    t.doneBy = CASE WHEN t.doneBy CONTAINS $userQuoted
                       THEN replace(replace(t.doneBy, $guestQuoted + ',', ''), ',' + $guestQuoted, '')
                       ELSE replace(t.doneBy, $guestQuoted, $userQuoted) END
RETURN count(t) AS n
