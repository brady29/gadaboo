// Who last changed an expense: the guest's become the account's.
MATCH (e:Expense {editedBy: $guestId})
SET e.editedBy = $userId
RETURN count(e) AS n
