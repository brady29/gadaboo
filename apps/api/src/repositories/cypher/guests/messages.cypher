// Trip chat messages the guest wrote, asked the agent for or was mentioned in. mentionsJson is a JSON list of ids;
// where it names the account as well, the account is in it once.
MATCH (m:Message)
WHERE m.authorId = $guestId OR m.askedById = $guestId OR m.mentionsJson CONTAINS $guestQuoted
SET m.authorId = CASE WHEN m.authorId = $guestId THEN $userId ELSE m.authorId END,
    m.askedById = CASE WHEN m.askedById = $guestId THEN $userId ELSE m.askedById END,
    m.mentionsJson = CASE WHEN m.mentionsJson CONTAINS $userQuoted
                       THEN replace(replace(m.mentionsJson, $guestQuoted + ',', ''), ',' + $guestQuoted, '')
                       ELSE replace(m.mentionsJson, $guestQuoted, $userQuoted) END
RETURN count(m) AS n
