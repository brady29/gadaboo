// Whether one of Gadaboo's own sample trips was ever shared, still live or taken down since.
MATCH (s:Share {id: $id})
RETURN count(s) > 0 AS made
