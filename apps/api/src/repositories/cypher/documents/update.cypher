MATCH (d:TripDocument {id: $id})
SET d += $props
RETURN d.id AS id
