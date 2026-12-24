// A source's newest release as its publisher last told us, and when we asked.
MATCH (r:SourceRelease {id: $source})
RETURN r.latest AS latest, r.checkedAt AS checkedAt
