// When an account with this id was last deleted (seconds), for refusing the tokens made before that.
MATCH (d:DeletedAccount {id: $hash})
RETURN d.at AS at
