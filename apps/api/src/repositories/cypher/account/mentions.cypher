// Other people's chat messages that mention them, and the agent's answers to them. mentionsJson is a JSON list of ids.
MATCH (m:Message)
WHERE m.askedById = $userId OR m.mentionsJson CONTAINS $quoted
SET m.askedById = CASE WHEN m.askedById = $userId THEN null ELSE m.askedById END,
    m.mentionsJson = replace(replace(replace(m.mentionsJson, $quoted + ',', ''), ',' + $quoted, ''), $quoted, '')
RETURN count(m) AS n
