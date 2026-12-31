MATCH (:User {id: $userId})-[r:ANSWERED]->(:GroupOption {id: $id})
DELETE r
