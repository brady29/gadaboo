// To-dos on trips that stay: nobody's to do, and no tick from someone who is gone.
MATCH (t:Todo)
WHERE t.assignee = $userId OR t.completedBy = $userId OR t.doneBy CONTAINS $quoted
SET t.assignee = CASE WHEN t.assignee = $userId THEN null ELSE t.assignee END,
    t.completedBy = CASE WHEN t.completedBy = $userId THEN null ELSE t.completedBy END,
    t.doneBy = replace(replace(replace(t.doneBy, $quoted + ',', ''), ',' + $quoted, ''), $quoted, '')
RETURN count(t) AS n
