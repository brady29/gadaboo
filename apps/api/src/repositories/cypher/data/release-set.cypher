MERGE (r:SourceRelease {id: $source})
SET r.latest = $latest, r.checkedAt = $checkedAt
RETURN r.id AS id
