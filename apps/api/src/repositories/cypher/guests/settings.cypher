// The guest's username, notification settings and "Ask me first". What the account set for itself stays. The username
// comes off the guest first: no two people can have the same one.
MATCH (g:User {id: $guestId}), (u:User {id: $userId})
WITH g, u, g.username AS username
SET g.username = null
SET u.username = coalesce(u.username, username),
    u.notifyJson = coalesce(u.notifyJson, g.notifyJson),
    u.assistantAskFirst = coalesce(u.assistantAskFirst, g.assistantAskFirst)
RETURN count(u) AS n
