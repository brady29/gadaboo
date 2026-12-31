MATCH (o:GroupOption {id: $id})
DETACH DELETE o
