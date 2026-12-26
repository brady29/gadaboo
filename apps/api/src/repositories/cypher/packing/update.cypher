MATCH (i:PackingItem {id: $id})
SET i += $props
RETURN properties(i) AS i
