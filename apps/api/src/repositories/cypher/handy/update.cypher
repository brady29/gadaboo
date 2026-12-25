MATCH (n:HandyNote {id: $id})
SET n += $props
RETURN n.id AS id
