// Notices the guest was sent, so the account isn't sent the same ones again that day. The id starts with theirs
// (services/notify/text.ts). One the account was sent as well is kept once.
MATCH (s:NoticeSent {userId: $guestId})
WITH s, $userId + substring(s.id, size($guestId)) AS id
OPTIONAL MATCH (mine:NoticeSent {id: id})
FOREACH (_ IN CASE WHEN mine IS NULL THEN [1] ELSE [] END | SET s.id = id, s.userId = $userId)
FOREACH (_ IN CASE WHEN mine IS NULL THEN [] ELSE [1] END | DELETE s)
RETURN count(*) AS n
