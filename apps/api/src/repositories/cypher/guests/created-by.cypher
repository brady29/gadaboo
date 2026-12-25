// Who made each idea, area, hotel, invite, file, to-do, expense, poll option, packing item, document and note: the
// guest's become the account's.
MATCH (n)
WHERE (n:Activity OR n:Area OR n:Hotel OR n:Invite OR n:Upload OR n:Todo OR n:Expense OR n:GroupOption OR n:PackingItem OR n:TripDocument OR n:HandyNote) AND n.createdBy = $guestId
SET n.createdBy = $userId
RETURN count(n) AS n
