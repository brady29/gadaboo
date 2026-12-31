// The record of the notices they were sent.
MATCH (s:NoticeSent {userId: $userId})
DELETE s
