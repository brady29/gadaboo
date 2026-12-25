// The guest's packing, documents and profile go to the account; what the account set for itself stays.
MATCH (g:User {id: $guestId}), (u:User {id: $userId})
SET u.passportsJson = coalesce(u.passportsJson, g.passportsJson),
    u.displayCurrency = coalesce(u.displayCurrency, g.displayCurrency),
    u.payJson = coalesce(u.payJson, g.payJson)
RETURN 1 AS ok
