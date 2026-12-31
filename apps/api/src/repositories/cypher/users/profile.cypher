// The private half of someone's profile. Only ever read for the person themselves.
MATCH (u:User {id: $id})
RETURN u.passportsJson AS passports, u.displayCurrency AS displayCurrency, u.payJson AS pay
